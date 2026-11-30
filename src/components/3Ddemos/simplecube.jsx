import { useEffect, useRef } from "react";
import { mat4 } from "gl-matrix"

const vertexSrc = `#version 300 es
layout(location = 0) in vec3 position;
uniform mat4 view;
uniform mat4 projection;
out vec3 vColor;
void main() {
  vColor = position * 0.5 + 0.5;
  gl_Position = projection * view * vec4(position, 1.0);
}`;

const fragmentSrc = `#version 300 es
precision mediump float;
in vec3 vColor;
out vec4 color;
void main() { color = vec4(vColor, 1.0); }`;

// 8 corners of a cube
const vertices = new Float32Array([
  -1,-1,-1,   1,-1,-1,  -1, 1,-1,   1, 1,-1,
  -1,-1, 1,   1,-1, 1,  -1, 1, 1,   1, 1, 1,
]);

// 12 triangles (2 per face), referring to the corners above
const indices = new Uint16Array([
  4,5,7, 4,7,6,   1,0,2, 1,2,3,   5,1,3, 5,3,7,
  0,4,6, 0,6,2,   6,7,3, 6,3,2,   0,1,5, 0,5,4,
]);

export default function SimpleCube() {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    console.info("[SimpleCube] effect started");
    const gl = canvas?.getContext("webgl2");
    if (!gl) {
    console.error("[SimpleCube] WebGL 2 context unavailable");
    return;
    }
    console.info("[SimpleCube] WebGL 2 context created");

    // Define shaders
    const program = gl.createProgram();
    const shaders = [
      [gl.VERTEX_SHADER, vertexSrc],
      [gl.FRAGMENT_SHADER, fragmentSrc],
    ];

    for (const [type, source] of shaders) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }

    //program.bind()
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);

    // Geometry
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    // Camera
    let yaw = 0.7, pitch = 0.5, distance = 6;
    const viewMat = mat4.create();
    const projectionMat = mat4.create();
    mat4.perspective(projectionMat, Math.PI / 4, canvas.width / canvas.height, 0.1, 100);
    const viewLoc = gl.getUniformLocation(program, "view");
    gl.uniformMatrix4fv(gl.getUniformLocation(program, "projection"), false, projectionMat);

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
    let frame;
    const draw = () => {
        const eye = [
            distance * Math.cos(pitch) * Math.sin(yaw),
            distance * Math.sin(pitch),
            distance * Math.cos(pitch) * Math.cos(yaw),
        ];
        mat4.lookAt(viewMat, eye, [0,0,0], [0,1,0]);
        gl.uniformMatrix4fv(viewLoc, false, viewMat);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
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