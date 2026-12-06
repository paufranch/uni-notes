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
uniform vec3 uColor;
uniform bool useLight;
in vec3 vNormalView;
out vec4 color;
void main() {
  float light = max(normalize(vNormalView).z, 0.0);
  if(useLight)
    color = vec4(uColor * light + vec3(0.5), 1.0);
  else
    color = vec4(uColor, 1.0);
}`;

const createMesh = () => ({ vertices: [], normals: [], indices: [] });

function addFace(mesh, corners, normal) {
  const first = mesh.vertices.length / 3;
  for (const corner of corners) {
    mesh.vertices.push(...corner);
    mesh.normals.push(...normal);
  }
  mesh.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
}

function addBox(mesh, center, size) {
  const [x, y, z] = center;
  const [halfWidth, halfHeight, halfDepth] = size.map((dimension) => dimension / 2);
  const faces = [
    { normal: [0, 0, 1], corners: [[-1,-1,1], [1,-1,1], [1,1,1], [-1,1,1]] },
    { normal: [0, 0,-1], corners: [[1,-1,-1], [-1,-1,-1], [-1,1,-1], [1,1,-1]] },
    { normal: [1, 0, 0], corners: [[1,-1,1], [1,-1,-1], [1,1,-1], [1,1,1]] },
    { normal: [-1,0, 0], corners: [[-1,-1,-1], [-1,-1,1], [-1,1,1], [-1,1,-1]] },
    { normal: [0, 1, 0], corners: [[-1,1,1], [1,1,1], [1,1,-1], [-1,1,-1]] },
    { normal: [0,-1, 0], corners: [[-1,-1,-1], [1,-1,-1], [1,-1,1], [-1,-1,1]] },
  ];
  const halfSize = [halfWidth, halfHeight, halfDepth];

  for (const face of faces) {
    const corners = face.corners.map((corner) => [
      x + corner[0] * halfSize[0],
      y + corner[1] * halfSize[1],
      z + corner[2] * halfSize[2],
    ]);
    addFace(mesh, corners, face.normal);
  }
}

const portalMesh = createMesh();
addBox(portalMesh, [-1.05, 0.3, 0], [0.3, 3, 0.3]);
addBox(portalMesh, [1.05, 0.3, 0], [0.3, 3, 0.3]);
addBox(portalMesh, [0, 1.65, 0], [2.4, 0.3, 0.3]);

const apertureMesh = createMesh();
addFace(
  apertureMesh,
  [[-0.9, -1.2, 0], [0.9, -1.2, 0], [0.9, 1.5, 0], [-0.9, 1.5, 0]],
  [0, 0, 1],
);

const floorMesh = createMesh();
addFace(
  floorMesh,
  [[-6, -1.2, -12], [-6, -1.2, 8], [6, -1.2, 8], [6, -1.2, -12]],
  [0, 1, 0],
);

// Portal
export default function StencilDemo02() {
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

    // Geometry
    const uploadMesh = (mesh) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.vertices), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.normals), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.indices), gl.STATIC_DRAW);
      gl.bindVertexArray(null);

      return { vao, indexCount: mesh.indices.length };
    };
    const portal = uploadMesh(portalMesh);
    const aperture = uploadMesh(apertureMesh);
    const floor = uploadMesh(floorMesh);

    // Camera
    let yaw = 0.7, pitch = 0.5, distance = 6;
    const viewMat = mat4.create();
    const projectionMat = mat4.create();
    mat4.perspective(projectionMat, Math.PI / 4, canvas.width / canvas.height, 0.001, 100);
    gl.useProgram(program);
    const viewLoc01 = gl.getUniformLocation(program, "view");
    const modelLoc01 = gl.getUniformLocation(program, "model");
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
        gl.uniform3f(gl.getUniformLocation(program, "uColor"), 1.0, 1.0, 1.0);
        // enable light
        gl.uniform1i(gl.getUniformLocation(program, "useLight"), 1.0);
        gl.uniformMatrix4fv(viewLoc01, false, viewMat);
        gl.uniformMatrix4fv(modelLoc01, false, modelMat);

        gl.disable(gl.STENCIL_TEST);
        gl.bindVertexArray(floor.vao);
        gl.drawElements(gl.TRIANGLES, floor.indexCount, gl.UNSIGNED_SHORT, 0);
        gl.enable(gl.STENCIL_TEST);

        // Pass 1. draw the aperture onto the stencil buffer
        gl.colorMask(false,false,false,false); // Disable writing color, only stencil
        gl.depthMask(false);
        gl.stencilFunc(
            gl.ALWAYS,
            1,
            0xFF,
        );
        gl.stencilMask(0xFF);
        gl.bindVertexArray(aperture.vao);
        gl.drawElements(gl.TRIANGLES, aperture.indexCount, gl.UNSIGNED_SHORT, 0);

        // Pass 2. draw the alternate scene
        gl.depthMask(true);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.colorMask(true, true, true, true);
        gl.depthMask(false);
        gl.stencilFunc(
            gl.EQUAL,
            1,
            0xFF,
        )
        gl.stencilMask(0x00);
        // disable light and change color
        gl.uniform1i(gl.getUniformLocation(program, "useLight"), 0.0);
        gl.uniform3f(gl.getUniformLocation(program, "uColor"), 0.9, 0.62, 0.72);
        gl.bindVertexArray(floor.vao);
        gl.drawElements(gl.TRIANGLES, floor.indexCount, gl.UNSIGNED_SHORT, 0);

        gl.depthMask(true);
        gl.depthFunc(gl.LESS);
        gl.stencilMask(0xFF);
        gl.disable(gl.STENCIL_TEST);

        // Pass 3. draw portal border
        gl.uniform1i(gl.getUniformLocation(program, "useLight"), 1.0); // enable light
        gl.uniform3f(gl.getUniformLocation(program, "uColor"), 1, 1, 1);
        gl.bindVertexArray(portal.vao);
        gl.drawElements(gl.TRIANGLES, portal.indexCount, gl.UNSIGNED_SHORT, 0);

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