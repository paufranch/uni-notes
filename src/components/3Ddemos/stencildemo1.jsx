import { useEffect, useRef } from "react";
import { mat4 } from "gl-matrix"

const vertexSrc = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
uniform mat4 view;
uniform mat4 projection;
uniform mat4 model;
out vec3 vNormalView;
void main() {
  mat3 normalMatrix = transpose(inverse(mat3(view * model)));
  vNormalView = normalize(normalMatrix * normal);
  gl_Position = projection * view * model * vec4(position, 1.0);
}`;

const fragmentSrc = `#version 300 es
precision mediump float;
in vec3 vNormalView;
out vec4 color;
void main() {
  float light = max(normalize(vNormalView).z, 0.0);
  color = vec4(vec3(light), 1.0);
}`;

const borderfragSrc = `#version 300 es
precision mediump float;
out vec4 color;
void main() { color = vec4(0.04, 0.28, 0.26, 1.0); }`;

// Four vertices per face give the cube flat face normals.
const vertices = new Float32Array([
  -1,-1, 1,   1,-1, 1,   1, 1, 1,  -1, 1, 1,
   1,-1,-1,  -1,-1,-1,  -1, 1,-1,   1, 1,-1,
   1,-1, 1,   1,-1,-1,   1, 1,-1,   1, 1, 1,
  -1,-1,-1,  -1,-1, 1,  -1, 1, 1,  -1, 1,-1,
  -1, 1, 1,   1, 1, 1,   1, 1,-1,  -1, 1,-1,
  -1,-1,-1,   1,-1,-1,   1,-1, 1,  -1,-1, 1,
]);

const normals = new Float32Array([
   0, 0, 1,   0, 0, 1,   0, 0, 1,   0, 0, 1,
   0, 0,-1,   0, 0,-1,   0, 0,-1,   0, 0,-1,
   1, 0, 0,   1, 0, 0,   1, 0, 0,   1, 0, 0,
  -1, 0, 0,  -1, 0, 0,  -1, 0, 0,  -1, 0, 0,
   0, 1, 0,   0, 1, 0,   0, 1, 0,   0, 1, 0,
   0,-1, 0,   0,-1, 0,   0,-1, 0,   0,-1, 0,
]);

// Two triangles per face.
const indices = new Uint16Array([
   0, 1, 2,  0, 2, 3,
   4, 5, 6,  4, 6, 7,
   8, 9,10,  8,10,11,
  12,13,14, 12,14,15,
  16,17,18, 16,18,19,
  20,21,22, 20,22,23,
]);

// Outline
export default function StencilDemo01() {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl2", {stencil: true});
    if (!gl) {
        return;
    }

    // Define shaders
    const program = gl.createProgram();
    const vertexShader = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vertexShader, vertexSrc)
    gl.compileShader(vertexShader);
    if (!gl.getShaderParameter(vertexShader, gl.COMPILE_STATUS)) {
        console.error(gl.getShaderInfoLog(vertexShader));
    }
    gl.attachShader(program, vertexShader);
    const fragmentShader = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fragmentShader, fragmentSrc);
    gl.compileShader(fragmentShader);
    if (!gl.getShaderParameter(fragmentShader, gl.COMPILE_STATUS)) {
        console.error(gl.getShaderInfoLog(fragmentShader));
    }
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    const programOutline = gl.createProgram();
    const fragmentOutline = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fragmentOutline, borderfragSrc);
    gl.compileShader(fragmentOutline);
    if (!gl.getShaderParameter(fragmentOutline, gl.COMPILE_STATUS)) {
        console.error(gl.getShaderInfoLog(fragmentOutline));
    }
    gl.attachShader(programOutline, vertexShader);
    gl.attachShader(programOutline, fragmentOutline);
    gl.linkProgram(programOutline);

    // Geometry
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    // Camera
    let yaw = 0.7, pitch = 0.5, distance = 6;
    const viewMat = mat4.create();
    const projectionMat = mat4.create();
    mat4.perspective(projectionMat, Math.PI / 4, canvas.width / canvas.height, 0.001, 100);
    gl.useProgram(program);
    const viewLoc01 = gl.getUniformLocation(program, "view");
    const modelLoc01 = gl.getUniformLocation(program, "model");
    gl.uniformMatrix4fv(gl.getUniformLocation(program, "projection"), false, projectionMat);
    gl.useProgram(programOutline);
    const viewLoc02 = gl.getUniformLocation(programOutline, "view");
    const modelLoc02 = gl.getUniformLocation(programOutline, "model");
    gl.uniformMatrix4fv(gl.getUniformLocation(programOutline, "projection"), false, projectionMat);

    // Controls
    let last = null;
    const down = (e) => {
        last = [e.clientX, e.clientY];
        canvas.setPointerCapture(e.pointerId);
    };
    const move = (e) => {
        if(!last) return;
        yaw -= (e.clientX - last[0]) * 0.01;
        pitch += (e.clientY - last[1]) * 0.01;
        pitch = Math.max(-1.5, Math.min(1.5, pitch)); // clamp pitch
        last = [e.clientX, e.clientY];
    };
    const up = () => (last = null);
    const wheel = (e) => {
        e.preventDefault();
        distance = Math.max(3, Math.min(20, distance + e.deltaY * 0.01));
    }

    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("wheel", wheel, { passive: false });

    // Render
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(
        gl.NOTEQUAL,
        1,
        0xFF,
    );
    gl.stencilOp(
        gl.KEEP,
        gl.KEEP,
        gl.REPLACE,
    );

    let frame;
    const draw = () => {
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
        const eye = [
            distance * Math.cos(pitch) * Math.sin(yaw),
            distance * Math.sin(pitch),
            distance * Math.cos(pitch) * Math.cos(yaw),
        ];
        gl.useProgram(program);
        const modelMat = mat4.create();
        mat4.lookAt(viewMat, eye, [0,0,0], [0,1,0]);
        gl.uniformMatrix4fv(viewLoc01, false, viewMat);
        gl.uniformMatrix4fv(modelLoc01, false, modelMat);

        // Pass 1. draw objects normally and write stencil buffer
        gl.stencilFunc(
            gl.ALWAYS,
            1,
            0xFF,
        );
        gl.stencilMask(0xFF);
        gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);

        // Pass 2. draw scaled version without stencil writing, but only those outside the
        // original fragments are outside the stencil so only those outside are written
        gl.stencilFunc(
            gl.NOTEQUAL,
            1,
            0xFF,
        );
        gl.stencilMask(0x00);
        gl.disable(gl.DEPTH_TEST);
        gl.useProgram(programOutline);
        mat4.scale(modelMat, modelMat, [1.2, 1.2, 1.2]);
        gl.uniformMatrix4fv(modelLoc02, false, modelMat);
        gl.uniformMatrix4fv(viewLoc02, false, viewMat);
        gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);

        gl.stencilMask(0xFF);
        gl.stencilFunc(gl.ALWAYS, 0, 0xFF);
        gl.enable(gl.DEPTH_TEST);

        frame = requestAnimationFrame(draw);
    };

    draw();

    return () =>  {
        cancelAnimationFrame(frame);
        canvas.removeEventListener("pointerdown", down);
        canvas.removeEventListener("pointermove", move);
        canvas.removeEventListener("pointerup", up);
        canvas.removeEventListener("pointercancel", up);
        canvas.removeEventListener("wheel", wheel);
    };
  }, []);

  return <canvas ref={ref} width={400} height={400} style={{ touchAction: "none" }} />
}