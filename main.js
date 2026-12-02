(() => {
  const canvas = document.querySelector("#orbit-scene");
  if (!canvas) return;
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true });
  if (!gl) {
    canvas.setAttribute("aria-label", "当前浏览器不支持交互式三维行星效果。");
    return;
  }

  const vertexSource = `
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    uniform mat4 uModel;
    uniform mat4 uViewProjection;
    varying vec3 vNormal;
    varying vec3 vPosition;
    void main() {
      vec4 world = uModel * vec4(aPosition, 1.0);
      vPosition = world.xyz;
      vNormal = mat3(uModel) * aNormal;
      gl_Position = uViewProjection * world;
      gl_PointSize = 2.0;
    }
  `;
  const fragmentSource = `
    precision mediump float;
    uniform vec3 uColor;
    uniform float uGlow;
    uniform float uAlpha;
    varying vec3 vNormal;
    varying vec3 vPosition;
    void main() {
      vec3 n = normalize(vNormal);
      vec3 light = normalize(vec3(-0.65, 0.8, 1.0));
      float diffuse = max(dot(n, light), 0.0);
      float rim = pow(1.0 - abs(dot(n, vec3(0.0, 0.0, 1.0))), 2.0);
      float shade = 0.22 + diffuse * 0.46 + rim * uGlow;
      gl_FragColor = vec4(uColor * shade, uAlpha);
    }
  `;

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const error = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`轨道场景着色器编译失败：${error}`);
    }
    return shader;
  }
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`轨道场景程序链接失败：${gl.getProgramInfoLog(program)}`);
  }
  gl.useProgram(program);

  const locations = {
    position: gl.getAttribLocation(program, "aPosition"),
    normal: gl.getAttribLocation(program, "aNormal"),
    model: gl.getUniformLocation(program, "uModel"),
    viewProjection: gl.getUniformLocation(program, "uViewProjection"),
    color: gl.getUniformLocation(program, "uColor"),
    glow: gl.getUniformLocation(program, "uGlow"),
    alpha: gl.getUniformLocation(program, "uAlpha"),
  };
  const buffers = [];
  function geometry(positions, normals, mode, color, glow, alpha, count) {
    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
    buffers.push(positionBuffer);
    const normalBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(normals), gl.STATIC_DRAW);
    buffers.push(normalBuffer);
    return { positionBuffer, normalBuffer, mode, color, glow, alpha, count };
  }

  const spherePositions = [];
  const sphereNormals = [];
  const sphereIndices = [];
  const rows = 54, columns = 80;
  for (let row = 0; row <= rows; row++) {
    const latitude = Math.PI * (row / rows - .5);
    for (let column = 0; column <= columns; column++) {
      const longitude = 2 * Math.PI * column / columns;
      const x = Math.cos(latitude) * Math.cos(longitude);
      const y = Math.sin(latitude);
      const z = Math.cos(latitude) * Math.sin(longitude);
      spherePositions.push(x, y, z);
      sphereNormals.push(x, y, z);
      if (row < rows && column < columns) {
        const a = row * (columns + 1) + column;
        const b = a + columns + 1;
        sphereIndices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const sphereIndexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sphereIndexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(sphereIndices), gl.STATIC_DRAW);

  const gridPositions = [];
  const gridNormals = [];
  for (let row = 2; row < rows; row += 3) {
    for (let column = 0; column < columns; column++) {
      for (let offset = 0; offset < 2; offset++) {
        const index = row * (columns + 1) + column + offset;
        gridPositions.push(spherePositions[index * 3], spherePositions[index * 3 + 1], spherePositions[index * 3 + 2]);
        gridNormals.push(sphereNormals[index * 3], sphereNormals[index * 3 + 1], sphereNormals[index * 3 + 2]);
      }
    }
  }
  for (let column = 0; column < columns; column += 5) {
    for (let row = 0; row < rows; row++) {
      for (let offset = 0; offset < 2; offset++) {
        const index = (row + offset) * (columns + 1) + column;
        gridPositions.push(spherePositions[index * 3], spherePositions[index * 3 + 1], spherePositions[index * 3 + 2]);
        gridNormals.push(sphereNormals[index * 3], sphereNormals[index * 3 + 1], sphereNormals[index * 3 + 2]);
      }
    }
  }
  const sphere = geometry(spherePositions, sphereNormals, gl.TRIANGLES, [0.16, 0.37, 0.5], .85, 1, sphereIndices.length);
  const grid = geometry(gridPositions, gridNormals, gl.LINES, [0.39, 0.87, 1], .3, .7, gridPositions.length / 3);

  function makeRing(radius, tilt, color, count = 320) {
    const positions = [], normals = [];
    for (let i = 0; i <= count; i++) {
      const angle = 2 * Math.PI * i / count;
      positions.push(radius * Math.cos(angle), radius * Math.sin(angle), 0);
      normals.push(0, 0, 1);
    }
    return { geometry: geometry(positions, normals, gl.LINE_STRIP, color, .45, .92, positions.length / 3), tilt };
  }
  const rings = [
    makeRing(1.45, .57, [0.25, 0.86, 1]),
    makeRing(1.67, -.32, [1, 0.39, 0.31]),
    makeRing(1.84, .19, [0.68, 0.49, 1]),
  ];

  const stars = [];
  let seed = 16402;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 280; i++) {
    const angle = random() * Math.PI * 2;
    const radius = 2.05 + random() * 2.9;
    stars.push(Math.cos(angle) * radius, (random() - .5) * 4.7, Math.sin(angle) * radius - .3);
  }
  const starGeometry = geometry(stars, stars, gl.POINTS, [0.72, 0.88, 1], .05, .78, stars.length / 3);

  function identity() { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  function multiply(a, b) {
    const out = new Array(16);
    for (let column = 0; column < 4; column++) {
      for (let row = 0; row < 4; row++) {
        out[column * 4 + row] = a[row] * b[column * 4] + a[4 + row] * b[column * 4 + 1] + a[8 + row] * b[column * 4 + 2] + a[12 + row] * b[column * 4 + 3];
      }
    }
    return out;
  }
  function rotateX(angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
  }
  function rotateY(angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
  }
  function rotateZ(angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  }
  function translate(z) {
    const matrix = identity();
    matrix[14] = z;
    return matrix;
  }
  function perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2);
    const nf = 1 / (near - far);
    return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
  }

  let rotationX = -.23, rotationY = .45;
  let pointer = null;
  let frame = 0;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  canvas.addEventListener("pointerdown", (event) => {
    pointer = { x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!pointer) return;
    rotationY += (event.clientX - pointer.x) * .008;
    rotationX += (event.clientY - pointer.y) * .008;
    rotationX = Math.max(-1.25, Math.min(1.25, rotationX));
    pointer = { x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener("pointerup", () => { pointer = null; });
  canvas.addEventListener("pointercancel", () => { pointer = null; });

  function draw(item, model, color = item.color, glow = item.glow, alpha = item.alpha) {
    gl.bindBuffer(gl.ARRAY_BUFFER, item.positionBuffer);
    gl.enableVertexAttribArray(locations.position);
    gl.vertexAttribPointer(locations.position, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, item.normalBuffer);
    gl.enableVertexAttribArray(locations.normal);
    gl.vertexAttribPointer(locations.normal, 3, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(locations.model, false, new Float32Array(model));
    gl.uniform3fv(locations.color, color);
    gl.uniform1f(locations.glow, glow);
    gl.uniform1f(locations.alpha, alpha);
    if (item === sphere) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sphereIndexBuffer);
      gl.drawElements(item.mode, item.count, gl.UNSIGNED_SHORT, 0);
    } else {
      gl.drawArrays(item.mode, 0, item.count);
    }
  }

  function render() {
    const bounds = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(bounds.width * dpr));
    const height = Math.max(1, Math.round(bounds.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const viewProjection = multiply(perspective(Math.PI / 3.35, width / height, .1, 30), translate(-5.3));
    gl.uniformMatrix4fv(locations.viewProjection, false, new Float32Array(viewProjection));
    draw(starGeometry, identity());
    const model = multiply(rotateY(rotationY), rotateX(rotationX));
    rings.forEach((ring, index) => {
      const orbit = multiply(model, multiply(rotateX(ring.tilt), rotateZ(index * .38)));
      draw(ring.geometry, orbit);
    });
    draw(sphere, model);
    draw(grid, model);
    if (!reducedMotion && !pointer) rotationY += .0015;
    frame = requestAnimationFrame(render);
  }
  render();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && frame) cancelAnimationFrame(frame);
    else if (!document.hidden) render();
  });

  const menu = document.querySelector(".menu-toggle");
  const nav = document.querySelector(".main-nav");
  menu.addEventListener("click", () => {
    const isOpen = menu.getAttribute("aria-expanded") === "true";
    menu.setAttribute("aria-expanded", String(!isOpen));
    menu.setAttribute("aria-label", isOpen ? "展开导航" : "收起导航");
    nav.classList.toggle("is-open", !isOpen);
  });
  nav.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => {
    nav.classList.remove("is-open");
    menu.setAttribute("aria-expanded", "false");
    menu.setAttribute("aria-label", "展开导航");
  }));
})();
