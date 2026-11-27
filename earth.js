var canvas;
var gl;

var program1, program2;   // Phong, Gouraud
var program;

var pointsArray = [];
var normalsArray = [];
var colorsArray = [];

var vBuffer, nBuffer, cBuffer;

// 지형
var step = 1;            // 격자 간격(도)
var heightScale = 0.05;  // 가장 높은 곳이 반지름의 몇 배만큼 올라올지
var maxElev = 0;

// 회전
var theta = -127.0;
var speed = 0.3;
var direction = true;
var spin = true;
var tilt = true;

// 카메라 (구면 좌표)
var radius = 4.0;
var camTheta = 0.0;
var camPhi = 15.0;
var dragging = false;
var oldX, oldY;

// 조명
var sunAngle = 300.0;
var sunMove = false;
var lightColor = [
    vec4(1.0, 1.0, 0.95, 1.0),   // 햇빛
    vec4(1.0, 0.55, 0.25, 1.0),  // 노을
    vec4(0.45, 0.55, 0.9, 1.0)   // 달빛
];
var colorIndex = 0;
var intensity = 1.0;
var ambientValue = 0.1;
var shininess = 40.0;
var pointLight = false;

var modelViewMatrix, projectionMatrix;


window.onload = function init()
{
    canvas = document.getElementById("gl-canvas");

    gl = WebGLUtils.setupWebGL(canvas);
    if(!gl) { alert("WebGL isn't available"); }

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.0, 0.0, 0.0, 1.0);
    gl.enable(gl.DEPTH_TEST);

    program1 = initShaders(gl, "vertex-shader", "fragment-shader");
    program2 = initShaders(gl, "vertex-shader2", "fragment-shader2");
    program = program1;
    gl.useProgram(program);

    for(var i = 0; i < elevation.length; i++)
        for(var j = 0; j < elevation[i].length; j++)
            if(elevation[i][j] > maxElev) maxElev = elevation[i][j];

    vBuffer = gl.createBuffer();
    nBuffer = gl.createBuffer();
    cBuffer = gl.createBuffer();

    makeEarth();
    setAttributes();
    setEvents();

    render();
};


// 위도 lat, 경도 lon 위치의 점. r 은 반지름
function sphereVertex(lat, lon, r)
{
    var phi = radians(lat);
    var lam = radians(lon);
    return vec4(r * Math.cos(phi) * Math.sin(lam),
                r * Math.sin(phi),
                r * Math.cos(phi) * Math.cos(lam),
                1.0);
}

// 고도에 따라 색을 정함. 마지막 값은 정반사 정도
function terrainColor(e, lat)
{
    if(e == 0) {
        if(Math.abs(lat) > 78) return vec4(0.85, 0.9, 0.95, 0.3);   // 북극 얼음
        return vec4(0.05, 0.2, 0.45, 1.0);                          // 바다
    }

    var h = e / maxElev;
    if(h < 0.15) {
        return mix(vec4(0.2, 0.5, 0.22, 0.08), vec4(0.48, 0.6, 0.27, 0.08), h / 0.15);
    }
    if(h < 0.35) {
        return mix(vec4(0.48, 0.6, 0.27, 0.08), vec4(0.55, 0.45, 0.31, 0.08), (h - 0.15) / 0.2);
    }
    if(h < 0.6) {
        return mix(vec4(0.55, 0.45, 0.31, 0.08), vec4(0.5, 0.45, 0.42, 0.1), (h - 0.35) / 0.25);
    }
    if(h < 0.8) {
        return mix(vec4(0.5, 0.45, 0.42, 0.1), vec4(0.95, 0.95, 0.97, 0.3), (h - 0.6) / 0.2);
    }
    return vec4(0.95, 0.95, 0.97, 0.3);                             // 눈
}

function makeEarth()
{
    pointsArray = [];
    normalsArray = [];
    colorsArray = [];

    var nLat = 180 / step;
    var nLon = 360 / step;

    // 격자점마다 위치, 법선, 색 계산
    var p = [], c = [];
    for(var i = 0; i <= nLat; i++) {
        p.push([]);
        c.push([]);
        var lat = 90 - i * step;
        for(var j = 0; j <= nLon; j++) {
            var lon = -180 + j * step;
            var e = elevation[i * step][j * step];
            var r = 1.0 + heightScale * e / maxElev;
            p[i].push(sphereVertex(lat, lon, r));
            c[i].push(terrainColor(e, lat));
        }
    }

    // 법선 계산
    // 그냥 구면 n = p 지만 지형이 올라와 있어서 옆 점들로 외적을 구함
    var n = [];
    for(var i = 0; i <= nLat; i++) {
        n.push([]);
        for(var j = 0; j <= nLon; j++) {
            if(i == 0) {
                n[i].push(vec4(0, 1, 0, 0));
                continue;
            }
            if(i == nLat) {
                n[i].push(vec4(0, -1, 0, 0)); 
                continue;
            }

            var left = (j == 0) ? nLon - 1 : j - 1;
            var right = (j == nLon) ? 1 : j + 1;

            var t1 = subtract(p[i][right], p[i][left]);   // 동쪽 방향
            var t2 = subtract(p[i-1][j], p[i+1][j]);      // 북쪽 방향
            var normal = normalize(cross(vec3(t1), vec3(t2)));
            n[i].push(vec4(normal[0], normal[1], normal[2], 0.0));
        }
    }

    // 사각형 하나 -> 삼각형 두 개
    for(var i = 0; i < nLat; i++) {
        for(var j = 0; j < nLon; j++) {
            pushVertex(p, n, c, i, j);
            pushVertex(p, n, c, i+1, j);
            pushVertex(p, n, c, i, j+1);

            pushVertex(p, n, c, i, j+1);
            pushVertex(p, n, c, i+1, j);
            pushVertex(p, n, c, i+1, j+1);
        }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, vBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, flatten(pointsArray), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, nBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, flatten(normalsArray), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, cBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, flatten(colorsArray), gl.STATIC_DRAW);
}

function pushVertex(p, n, c, i, j)
{
    pointsArray.push(p[i][j]);
    normalsArray.push(n[i][j]);
    colorsArray.push(c[i][j]);
}

// 셰이더 프로그램 변경시 attribute 위치 다시 연결
function setAttributes()
{
    gl.bindBuffer(gl.ARRAY_BUFFER, vBuffer);
    var vPosition = gl.getAttribLocation(program, "vPosition");
    gl.vertexAttribPointer(vPosition, 4, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(vPosition);

    gl.bindBuffer(gl.ARRAY_BUFFER, nBuffer);
    var vNormal = gl.getAttribLocation(program, "vNormal");
    gl.vertexAttribPointer(vNormal, 4, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(vNormal);

    gl.bindBuffer(gl.ARRAY_BUFFER, cBuffer);
    var vColor = gl.getAttribLocation(program, "vColor");
    gl.vertexAttribPointer(vColor, 4, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(vColor);
}


function setEvents()
{
    document.getElementById("heightSlider").onchange = function(event) {
        heightScale = event.target.value / 100;
        makeEarth();
    };
    document.getElementById("resMenu").onchange = function(event) {
        step = parseInt(event.target.value);
        makeEarth();
    };

    document.getElementById("speedSlider").onchange = function(event) {
        speed = parseFloat(event.target.value);
    };
    document.getElementById("dirButton").onclick = function() { direction = !direction; };
    document.getElementById("stopButton").onclick = function() { spin = !spin; };
    document.getElementById("tiltCheck").onchange = function(event) { tilt = event.target.checked; };

    window.onkeydown = function(event) {
        var key = String.fromCharCode(event.keyCode);
        switch(key) {
            case '1': direction = !direction; break;
            case '2': speed *= 2.0; break;
            case '3': speed /= 2.0; break;
        }
    };

    document.getElementById("radiusSlider").oninput = function(event) {
        radius = parseFloat(event.target.value);
    };
    document.getElementById("thetaSlider").oninput = function(event) {
        camTheta = parseFloat(event.target.value); 
    };
    document.getElementById("phiSlider").oninput = function(event) { 
        camPhi = parseFloat(event.target.value); 
    };

    // 드래그한 만큼 카메라 각도를 바꿈
    canvas.onmousedown = function(event) {
        dragging = true;
        oldX = event.clientX;
        oldY = event.clientY;
    };
    canvas.onmouseup = function() { 
        dragging = false; 
    };
    canvas.onmouseleave = function() { 
        dragging = false; 
    };
    canvas.onmousemove = function(event) {
        if(!dragging) {
            return;
        }
        camTheta -= (event.clientX - oldX) * 0.5;
        camPhi += (event.clientY - oldY) * 0.5;
        if(camPhi > 80) {
            camPhi = 80;
        }
        if(camPhi < -80) {
            camPhi = -80;
        }
        if(camTheta > 180) {
            camTheta -= 360;
        }
        if(camTheta < -180) {
            camTheta += 360;
        }
        oldX = event.clientX;
        oldY = event.clientY;
        document.getElementById("thetaSlider").value = camTheta;
        document.getElementById("phiSlider").value = camPhi;
    };

    document.getElementById("sunSlider").oninput = function(event) { sunAngle = parseFloat(event.target.value); };
    document.getElementById("sunCheck").onchange = function(event) { sunMove = event.target.checked; };
    document.getElementById("colorMenu").onchange = function(event) { colorIndex = event.target.selectedIndex; };
    document.getElementById("intensitySlider").oninput = function(event) { intensity = parseFloat(event.target.value); };
    document.getElementById("ambientSlider").oninput = function(event) { ambientValue = parseFloat(event.target.value); };
    document.getElementById("shininessSlider").oninput = function(event) { shininess = parseFloat(event.target.value); };
    document.getElementById("lightMenu").onchange = function(event) { pointLight = (event.target.selectedIndex == 1); };

    document.getElementById("shadingMenu").onchange = function(event) {
        program = (event.target.selectedIndex == 0) ? program1 : program2;
        gl.useProgram(program);
        setAttributes();
    };
}


function render()
{
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if(spin) theta += (direction ? speed : -speed);
    if(sunMove) {
        sunAngle += 0.3;
        if(sunAngle > 360) {
            sunAngle -= 360;
        }
        document.getElementById("sunSlider").value = sunAngle;
    }

    // 카메라
    var eye = vec3(radius * Math.cos(radians(camPhi)) * Math.sin(radians(camTheta)),
                   radius * Math.sin(radians(camPhi)),
                   radius * Math.cos(radians(camPhi)) * Math.cos(radians(camTheta)));
    var viewMatrix = lookAt(eye, vec3(0, 0, 0), vec3(0, 1, 0));

    // 자전(y축) 후 자전축 기울이기(z축)
    var modelMatrix = rotateY(theta);
    if(tilt) modelMatrix = mult(rotateZ(23.5), modelMatrix);

    modelViewMatrix = mult(viewMatrix, modelMatrix);
    projectionMatrix = perspective(40.0, canvas.width / canvas.height, 0.1, 20.0);

    // 태양은 월드 좌표에 고정 -> 셰이더는 눈 좌표로 계산하므로 viewMatrix를 곱해서 넘김
    var a = radians(sunAngle);
    var lightPosition;
    if(pointLight) lightPosition = vec4(3 * Math.sin(a), 0.0, 3 * Math.cos(a), 1.0);
    else lightPosition = vec4(Math.sin(a), 0.0, Math.cos(a), 0.0);
    lightPosition = mult(viewMatrix, lightPosition);

    var c = lightColor[colorIndex];
    var lightAmbient = vec4(c[0] * ambientValue, c[1] * ambientValue, c[2] * ambientValue, 1.0);
    var lightDiffuse = vec4(c[0] * intensity, c[1] * intensity, c[2] * intensity, 1.0);
    var lightSpecular = vec4(c[0] * intensity * 0.6, c[1] * intensity * 0.6, c[2] * intensity * 0.6, 1.0);

    gl.uniformMatrix4fv(gl.getUniformLocation(program, "modelViewMatrix"), false, flatten(modelViewMatrix));
    gl.uniformMatrix4fv(gl.getUniformLocation(program, "projectionMatrix"), false, flatten(projectionMatrix));
    gl.uniform4fv(gl.getUniformLocation(program, "lightPosition"), flatten(lightPosition));
    gl.uniform4fv(gl.getUniformLocation(program, "lightAmbient"), flatten(lightAmbient));
    gl.uniform4fv(gl.getUniformLocation(program, "lightDiffuse"), flatten(lightDiffuse));
    gl.uniform4fv(gl.getUniformLocation(program, "lightSpecular"), flatten(lightSpecular));
    gl.uniform1f(gl.getUniformLocation(program, "shininess"), shininess);

    gl.drawArrays(gl.TRIANGLES, 0, pointsArray.length);

    requestAnimFrame(render);
}
