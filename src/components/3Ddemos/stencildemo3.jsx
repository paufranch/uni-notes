import { useEffect, useRef } from "react";
import * as THREE from "three";
import { mat4 } from "gl-matrix";
import { MTLLoader } from "three/addons/loaders/MTLLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";

const modelDirectory = `${import.meta.env.BASE_URL}/models/SpencerMansion`;
const mtlUrl = `${modelDirectory}/s600_floor_spancer.mtl`;
const objUrl = `${modelDirectory}/s600_floor_spancer.obj`;

// Window opening centers and horizontal axes in the source OBJ coordinates.
const windowOpenings = [
  { center: [2290.17, 301, -944.48], right: [0.906, 0, -0.423] },
  { center: [2634.09, 301, -1143.59], right: [0.819, 0, -0.574] },
  { center: [3193.3, 301, -1704.12], right: [0.574, 0, -0.819] },
  { center: [3391.59, 301, -2048.51], right: [0.423, 0, -0.906] },
];
const lightTravelDirection = [-Math.SQRT1_2, 0, -Math.SQRT1_2];
const lightVolumeLength = 1200;

const vertexSrc = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec2 uv;
uniform mat4 model;
uniform mat4 view;
uniform mat4 projection;
out vec3 vNormal;
out vec2 vUv;
void main() {
  vNormal = mat3(model) * normal;
  vUv = uv;
  gl_Position = projection * view * model * vec4(position, 1.0);
}`;

const fragmentSrc = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec2 vUv;
uniform vec3 materialColor;
uniform float opacity;
uniform sampler2D diffuseMap;
uniform sampler2D alphaMap;
uniform bool hasDiffuseMap;
uniform bool hasAlphaMap;
uniform bool isLightVolume;
uniform bool light;
uniform vec2 diffuseRepeat;
uniform vec2 diffuseOffset;
uniform vec2 alphaRepeat;
uniform vec2 alphaOffset;
out vec4 color;
void main() {
  if(isLightVolume)
  {
    color = vec4(0.98, 0.839, 0.647, 0.1);
    return;
  }
  vec4 diffuse = vec4(1.0);
  if (hasDiffuseMap) {
    diffuse = texture(diffuseMap, vUv * diffuseRepeat + diffuseOffset);
  }
  float alpha = diffuse.a * opacity;
  if (hasAlphaMap) {
    alpha *= texture(alphaMap, vUv * alphaRepeat + alphaOffset).g;
  }
  vec3 lightDirection = normalize(vec3(0.4, 0.8, 0.3));
  float lighting = 0.25 + 0.75 * max(dot(normalize(vNormal), lightDirection), 0.0);
  float ambient = 0.5;
  if(!light)
    color = vec4(materialColor * diffuse.rgb * ambient, alpha);
  else
    color = vec4(materialColor * diffuse.rgb * lighting, alpha);
}`;

function createProgram(gl) {
  const compileShader = (type, source) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error("Error compilando shader:", gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };

  const vertexShader = compileShader(gl.VERTEX_SHADER, vertexSrc);
  const fragmentShader = compileShader(gl.FRAGMENT_SHADER, fragmentSrc);
  if (!vertexShader || !fragmentShader) {
    if (vertexShader) gl.deleteShader(vertexShader);
    if (fragmentShader) gl.deleteShader(fragmentShader);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    return null;
  }
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error("Error enlazando shaders:", gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function getWrapMode(gl, mode) {
  if (mode === THREE.RepeatWrapping) return gl.REPEAT;
  if (mode === THREE.MirroredRepeatWrapping) return gl.MIRRORED_REPEAT;
  return gl.CLAMP_TO_EDGE;
}

export default function SpencerMansion() {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl2", {stencil: true});
    if (!gl) {
      console.error("WebGL 2 context unavailable");
      return;
    }

    const program = createProgram(gl);
    if (!program) return;
    gl.useProgram(program);

    const uniforms = {
      model: gl.getUniformLocation(program, "model"),
      view: gl.getUniformLocation(program, "view"),
      projection: gl.getUniformLocation(program, "projection"),
      materialColor: gl.getUniformLocation(program, "materialColor"),
      opacity: gl.getUniformLocation(program, "opacity"),
      diffuseMap: gl.getUniformLocation(program, "diffuseMap"),
      alphaMap: gl.getUniformLocation(program, "alphaMap"),
      hasDiffuseMap: gl.getUniformLocation(program, "hasDiffuseMap"),
      hasAlphaMap: gl.getUniformLocation(program, "hasAlphaMap"),
      isLightVolume: gl.getUniformLocation(program, "isLightVolume"),
      light: gl.getUniformLocation(program, "light"),
      diffuseRepeat: gl.getUniformLocation(program, "diffuseRepeat"),
      diffuseOffset: gl.getUniformLocation(program, "diffuseOffset"),
      alphaRepeat: gl.getUniformLocation(program, "alphaRepeat"),
      alphaOffset: gl.getUniformLocation(program, "alphaOffset"),
    };

    let disposed = false;
    let loadedObject = null;
    let materialCreator = null;
    let gpuMeshes = [];
    let lightVolumes = [];
    const gpuTextures = new Map();
    const buffers = [];
    const vaos = [];
    const modelMat = mat4.create();
    const viewMat = mat4.create();
    const projectionMat = mat4.create();
    const viewLoc = uniforms.view;
    const orbitCenter = [0.5, 0, 0];
    const initialCameraPosition = [0.7, -0.1, -0.6];
    const offsetX = initialCameraPosition[0] - orbitCenter[0];
    const offsetZ = initialCameraPosition[2] - orbitCenter[2];
    const orbitRadius = Math.hypot(offsetX, offsetZ);
    let orbitYaw = Math.atan2(offsetX, offsetZ);
    let pitch = Math.atan2(
      orbitCenter[1] - initialCameraPosition[1],
      orbitRadius,
    );
    let lastPointer = null;
    let frame;

    const uploadTexture = (texture) => {
      if (!texture?.image) return null;
      if (gpuTextures.has(texture.uuid)) return gpuTextures.get(texture.uuid);

      const handle = gl.createTexture();
      if (!handle) {
        console.error("No se pudo crear una textura WebGL:", texture.uuid);
        return null;
      }

      try {
        gl.bindTexture(gl.TEXTURE_2D, handle);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          texture.image,
        );
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, getWrapMode(gl, texture.wrapS));
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, getWrapMode(gl, texture.wrapT));
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
      } catch (error) {
        console.error("No se pudo subir una textura a WebGL:", error);
        gl.deleteTexture(handle);
        return null;
      }

      gpuTextures.set(texture.uuid, handle);
      return handle;
    };

    const createLightVolume = (opening, center, scale) => {
      const rightLength = Math.hypot(...opening.right);
      const right = opening.right.map((value) => value / rightLength);
      const up = [0, 1, 0];
      const origin = opening.center.map(
        (value, axis) => value + lightTravelDirection[axis] * 8,
      );
      const halfWidth = 68;
      const halfHeight = 142;
      const nearCorners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([rightSign, upSign]) =>
        origin.map((value, axis) =>
          value +
          right[axis] * rightSign * halfWidth +
          up[axis] * upSign * halfHeight,
        ),
      );
      const farCorners = nearCorners.map((corner) =>
        corner.map(
          (value, axis) => value + lightTravelDirection[axis] * lightVolumeLength,
        ),
      );

      const positions = [];
      const normals = [];
      const uvs = [];
      const pushVertex = (point) => {
        positions.push(
          (point[0] - center.x) * scale,
          (point[1] - center.y) * scale,
          (point[2] - center.z) * scale,
        );
        normals.push(0, 1, 0);
        uvs.push(0, 0);
      };

      // Caras laterales (invertidas a CCW exterior)
      for (let i = 0; i < nearCorners.length; i += 1) {
        const next = (i + 1) % nearCorners.length;
        for (const point of [
          nearCorners[i],
          farCorners[next],
          nearCorners[next],
          nearCorners[i],
          farCorners[i],
          farCorners[next],
        ]) {
          pushVertex(point);
        }
      }
      // Tapas near y far (invertidas a CCW exterior)
      for (const point of [
        nearCorners[0],
        nearCorners[1],
        nearCorners[2],
        nearCorners[0],
        nearCorners[2],
        nearCorners[3],
        farCorners[0],
        farCorners[2],
        farCorners[1],
        farCorners[0],
        farCorners[3],
        farCorners[2],
      ]) {
        pushVertex(point);
      }

      const vao = gl.createVertexArray();
      if (!vao) {
        console.error("No se pudo crear el vertex array de un light volume.");
        return null;
      }
      vaos.push(vao);
      gl.bindVertexArray(vao);

      for (const [location, data, size] of [
        [0, new Float32Array(positions), 3],
        [1, new Float32Array(normals), 3],
        [2, new Float32Array(uvs), 2],
      ]) {
        const buffer = gl.createBuffer();
        if (!buffer) {
          console.error("No se pudo crear un buffer del light volume.");
          gl.bindVertexArray(null);
          return null;
        }
        buffers.push(buffer);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
      }

      gl.bindVertexArray(null);
      return { vao, vertexCount: positions.length / 3 };
    };

    const createGpuMesh = (mesh, center, scale) => {
      const geometry = mesh.geometry.clone();
      geometry.applyMatrix4(mesh.matrixWorld);
      if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();

      const positionAttribute = geometry.getAttribute("position");
      const normalAttribute = geometry.getAttribute("normal");
      const uvAttribute = geometry.getAttribute("uv");
      if (!positionAttribute || !normalAttribute) {
        console.error("La malla no contiene posiciones o normales:", mesh.name);
        geometry.dispose();
        return null;
      }

      const positions = new Float32Array(positionAttribute.array);
      for (let i = 0; i < positions.length; i += 3) {
        positions[i] = (positions[i] - center.x) * scale;
        positions[i + 1] = (positions[i + 1] - center.y) * scale;
        positions[i + 2] = (positions[i + 2] - center.z) * scale;
      }
      const uvs = uvAttribute
        ? new Float32Array(uvAttribute.array)
        : new Float32Array(positionAttribute.count * 2);

      const vao = gl.createVertexArray();
      if (!vao) {
        console.error("No se pudo crear un vertex array para:", mesh.name);
        geometry.dispose();
        return null;
      }
      vaos.push(vao);
      gl.bindVertexArray(vao);

      const bindAttribute = (location, data, size) => {
        const buffer = gl.createBuffer();
        if (!buffer) {
          console.error("No se pudo crear un buffer WebGL para:", mesh.name);
          return;
        }
        buffers.push(buffer);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
      };

      bindAttribute(0, positions, 3);
      bindAttribute(1, normalAttribute.array, 3);
      bindAttribute(2, uvs, 2);

      const indexAttribute = geometry.index;
      if (indexAttribute) {
        const indexBuffer = gl.createBuffer();
        if (!indexBuffer) {
          console.error("No se pudo crear el buffer de índices para:", mesh.name);
          gl.bindVertexArray(null);
          geometry.dispose();
          return null;
        }
        buffers.push(indexBuffer);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indexAttribute.array, gl.STATIC_DRAW);
      }
      gl.bindVertexArray(null);

      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const groups = geometry.groups.length
        ? geometry.groups
        : [{
            start: 0,
            count: indexAttribute ? indexAttribute.count : positionAttribute.count,
            materialIndex: 0,
          }];

      const drawGroups = groups.map((group) => {
        const material = materials[group.materialIndex] ?? materials[0];
        const diffuseTexture = material?.map ?? null;
        const alphaTexture = material?.alphaMap ?? null;
        const color = material?.color
          ? material.color.getRGB(new THREE.Color(), THREE.SRGBColorSpace)
          : new THREE.Color(1, 1, 1);
        return {
          start: group.start,
          count: group.count,
          material,
          color,
          diffuseTexture,
          alphaTexture,
          diffuseHandle: uploadTexture(diffuseTexture),
          alphaHandle: uploadTexture(alphaTexture),
          transparent: Boolean(material?.transparent || (material?.opacity ?? 1) < 1),
        };
      });

      geometry.dispose();
      return {
        vao,
        indexed: Boolean(indexAttribute),
        indexType: indexAttribute?.array instanceof Uint32Array
          ? gl.UNSIGNED_INT
          : indexAttribute?.array instanceof Uint8Array
            ? gl.UNSIGNED_BYTE
            : gl.UNSIGNED_SHORT,
        indexBytes: indexAttribute?.array.BYTES_PER_ELEMENT ?? 0,
        vertexCount: positionAttribute.count,
        drawGroups,
      };
    };

    const prepareModel = () => {
      if (disposed || !loadedObject) return;
      loadedObject.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(loadedObject);
      if (bounds.isEmpty()) {
        console.error("El OBJ no contiene geometría para renderizar.");
        return;
      }

      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      const largestDimension = Math.max(size.x, size.y, size.z);
      if (!Number.isFinite(largestDimension) || largestDimension === 0) {
        console.error("No se pudo calcular el tamaño del modelo OBJ.");
        return;
      }
      const scale = 2 / largestDimension;

      lightVolumes = windowOpenings
        .map((opening) => createLightVolume(opening, center, scale))
        .filter(Boolean);

      loadedObject.traverse((child) => {
        if (!child.isMesh) return;
        const gpuMesh = createGpuMesh(child, center, scale);
        if (gpuMesh) gpuMeshes.push(gpuMesh);
      });
    };

    const manager = new THREE.LoadingManager();
    manager.onLoad = prepareModel;
    manager.onError = (url) => console.error("No se pudo cargar un recurso del modelo:", url);

    new MTLLoader(manager).load(
      mtlUrl,
      (materials) => {
        if (disposed) return;
        materialCreator = materials;
        materials.preload();
        new OBJLoader(manager).setMaterials(materials).load(
          objUrl,
          (object) => {
            loadedObject = object;
          },
          undefined,
          (error) => console.error("Error cargando el OBJ:", error),
        );
      },
      undefined,
      (error) => console.error("Error cargando el MTL:", error),
    );

    const updateProjection = () => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      mat4.perspective(
        projectionMat,
        Math.PI / 4,
        canvas.width / canvas.height,
        0.01,
        100,
      );
      gl.uniformMatrix4fv(uniforms.projection, false, projectionMat);
    };
    updateProjection();

    // Controls
    let last = null;
    const down = (e) => {
        last = [e.clientX, e.clientY];
        canvas.setPointerCapture(e.pointerId);
    };
    const move = (e) => {
        if(!last) return;
        orbitYaw -= (e.clientX - last[0]) * 0.01;
        pitch -= (e.clientY - last[1]) * 0.01;
        pitch = Math.max(-1.5, Math.min(1.5, pitch)); // clamp pitch
        last = [e.clientX, e.clientY];
    };
    const up = () => (last = null);

    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    //gl.clearColor(0.08, 0.09, 0.11, 1);
    const draw = () => {
      const cameraPosition = [
        orbitCenter[0] + Math.sin(orbitYaw) * orbitRadius,
        initialCameraPosition[1],
        orbitCenter[2] + Math.cos(orbitYaw) * orbitRadius,
      ];
      const viewDirection = [
        -Math.cos(pitch) * Math.sin(orbitYaw),
        Math.sin(pitch),
        -Math.cos(pitch) * Math.cos(orbitYaw),
      ];
      const target = cameraPosition.map(
        (value, i) => value + viewDirection[i],
      );
      mat4.lookAt(viewMat, cameraPosition, target, [0, 1, 0]);
      gl.uniformMatrix4fv(viewLoc, false, viewMat);
      gl.uniformMatrix4fv(uniforms.model, false, modelMat);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // Pass 1. Dibujar la escena normal en penumbra
      const drawGroup = (gpuMesh, group) => {
        const material = group.material;
        gl.uniform3f(
          uniforms.materialColor,
          group.color.r,
          group.color.g,
          group.color.b,
        );
        gl.uniform1f(uniforms.opacity, material?.opacity ?? 1);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, group.diffuseHandle);
        gl.uniform1i(uniforms.diffuseMap, 0);
        gl.uniform1i(uniforms.hasDiffuseMap, Boolean(group.diffuseHandle));
        gl.uniform2f(
          uniforms.diffuseRepeat,
          group.diffuseTexture?.repeat.x ?? 1,
          group.diffuseTexture?.repeat.y ?? 1,
        );
        gl.uniform2f(
          uniforms.diffuseOffset,
          group.diffuseTexture?.offset.x ?? 0,
          group.diffuseTexture?.offset.y ?? 0,
        );

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, group.alphaHandle);
        gl.uniform1i(uniforms.alphaMap, 1);
        gl.uniform1i(uniforms.hasAlphaMap, Boolean(group.alphaHandle));
        gl.uniform2f(
          uniforms.alphaRepeat,
          group.alphaTexture?.repeat.x ?? 1,
          group.alphaTexture?.repeat.y ?? 1,
        );
        gl.uniform2f(
          uniforms.alphaOffset,
          group.alphaTexture?.offset.x ?? 0,
          group.alphaTexture?.offset.y ?? 0,
        );

        if (gpuMesh.indexed) {
          gl.drawElements(
            gl.TRIANGLES,
            group.count,
            gpuMesh.indexType,
            group.start * gpuMesh.indexBytes,
          );
        } else {
          gl.drawArrays(gl.TRIANGLES, group.start, group.count);
        }
      };

      gl.depthMask(true);
      gl.uniform1i(uniforms.isLightVolume, 0);
      gl.uniform1i(uniforms.light, 0);
      for (const gpuMesh of gpuMeshes) {
        gl.bindVertexArray(gpuMesh.vao);
        for (const group of gpuMesh.drawGroups) {
          if (!group.transparent) drawGroup(gpuMesh, group);
        }
      }
    
      // Pass 2. Marcar volumenes de luz en el stencil buffer
      gl.enable(gl.STENCIL_TEST);
        gl.stencilMask(0xFF);
        gl.clear(gl.STENCIL_BUFFER_BIT);

      gl.colorMask(false, false, false, false); // No dibujamos en el color buffer
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);

      gl.stencilFunc(gl.ALWAYS, 0, 0xFF);

      gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.INCR_WRAP, gl.KEEP);
      gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.DECR_WRAP, gl.KEEP);

      gl.uniform1i(uniforms.isLightVolume, 1);
      for (const volume of lightVolumes) {
        gl.bindVertexArray(volume.vao);
        gl.drawArrays(gl.TRIANGLES, 0, volume.vertexCount);
      }

      // Pass 3. Iluminar superficies
      gl.colorMask(true, true, true, true);
      gl.enable(gl.CULL_FACE);

      gl.stencilFunc(gl.NOTEQUAL, 0, 0xFF);
      gl.stencilMask(0x00);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthFunc(gl.LEQUAL);

      gl.uniform1i(uniforms.isLightVolume, 0);
      gl.uniform1i(uniforms.light, 1);
      gl.depthMask(true);
      for (const gpuMesh of gpuMeshes) {
        gl.bindVertexArray(gpuMesh.vao);
        for (const group of gpuMesh.drawGroups) {
          if (!group.transparent) drawGroup(gpuMesh, group);
        }
      }

      // Pass 4. Dibujar godrays
      gl.clearStencil(0);
      gl.clear(gl.STENCIL_BUFFER_BIT);
      gl.stencilMask(0xFF);
      gl.stencilFunc(gl.NOTEQUAL, 1, 0xFF);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      gl.enable(gl.DEPTH_TEST);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.cullFace(gl.BACK);

      gl.uniform1i(uniforms.isLightVolume, 1);
      for (const volume of lightVolumes) {
        gl.bindVertexArray(volume.vao);
        gl.drawArrays(gl.TRIANGLES, 0, volume.vertexCount);
      }

      // Clean-up
      gl.disable(gl.STENCIL_TEST);
        gl.stencilMask(0xFF);
        gl.colorMask(true, true, true, true);
        gl.depthMask(true);
        gl.depthFunc(gl.LESS);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1i(uniforms.isLightVolume, 0);
      for (const gpuMesh of gpuMeshes) {
        gl.bindVertexArray(gpuMesh.vao);
        for (const group of gpuMesh.drawGroups) {
          if (group.transparent) drawGroup(gpuMesh, group);
        }
      }
      gl.bindVertexArray(null);
      frame = requestAnimationFrame(draw);
    };
    draw();

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      canvas.removeEventListener("pointerdown", down);
        canvas.removeEventListener("pointermove", move);
        canvas.removeEventListener("pointerup", up);
        canvas.removeEventListener("pointercancel", up);
      for (const buffer of buffers) gl.deleteBuffer(buffer);
      for (const vao of vaos) gl.deleteVertexArray(vao);
      for (const texture of gpuTextures.values()) gl.deleteTexture(texture);
      if (materialCreator) {
        for (const material of Object.values(materialCreator.materials)) {
          material.dispose();
        }
      }
      gl.deleteProgram(program);
    };
  }, []);

  return <canvas ref={ref} width={400} height={400} style={{ touchAction: "none" }} />;
}
