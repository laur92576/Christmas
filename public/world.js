import * as T from "/three/three.module.js";
const rand = Math.random,
  tau = 2 * Math.PI;
export function world(canvas) {
  let renderer;
  try {
    const context = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
    });
    if (context)
      renderer = new T.WebGLRenderer({
        context,
        canvas,
        alpha: true,
        antialias: true,
      });
  } catch {
    renderer = null;
  }
  const scene = new T.Scene(),
    cam = new T.Camera(),
    geo = new T.BufferGeometry();
  let n = !renderer ? 13500 : innerWidth < 700 ? 26000 : 59000;
  const positions = [],
    galaxy = [],
    colors = [],
    heart = [],
    sizes = [];
  for (let i = 0; i < n; i++) {
    const a = rand() * tau,
      f = rand(),
      k = rand(),
      ring = k > 0.86 && k < 0.97,
      red = k >= 0.97;
    let h = Math.sqrt(f),
      angle = a,
      r =
        0.57 *
        h *
        (0.55 + 0.45 * ((h * 9) % 1)) *
        (0.35 + 0.65 * Math.pow(rand(), 0.33)),
      y = 0.92 - 1.78 * h;
    let size = 1 + rand() * 3,
      col = [0.02, 0.22 + rand() * 0.53, 0.12 + rand() * 0.22];
    if (rand() < 0.12) col = [0.32, 1, 0.66];
    if (rand() < 0.025) {
      col = [1, 0.78, 0.3];
      size = 7;
    }
    if (ring) {
      angle = h * 30;
      r = 0.58 * h + 0.012 * rand();
      y += rand() * 0.048;
      col = [1, 0.68 + rand() * 0.25, 0.24];
      size = rand() * 4 + 1;
    }
    if (red) {
      let j = i % 93;
      h = 0.18 + 0.81 * Math.sqrt(j / 93);
      angle = j * 2.4;
      r = 0.5 * h + 0.023 * Math.sin(a);
      y = 0.92 - 1.78 * h + 0.024 * Math.cos(a);
      col = [1, 0.015, 0.022];
      size = 10;
    }
    positions.push(r * Math.cos(angle), y, r * Math.sin(angle));
    colors.push(...col);
    sizes.push(size);
    galaxy.push(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
    let u = rand() * tau,
      v = rand() * Math.PI,
      rad = Math.pow(rand(), 0.19);
    heart.push(
      0.86 * Math.pow(Math.sin(u), 3) * rad,
      0.05 *
        (13 * Math.cos(u) -
          5 * Math.cos(2 * u) -
          2 * Math.cos(3 * u) -
          Math.cos(4 * u)) *
        rad,
      0.32 * Math.cos(v) * Math.sqrt(1 - rad * rad),
    );
  }
  for (let [key, val] of Object.entries({
    position: positions,
    galaxy,
    heart,
    tint: colors,
    size: sizes,
  }))
    geo.setAttribute(
      key,
      new T.Float32BufferAttribute(val, key === "size" ? 1 : 3),
    );
  const uniforms = Object.fromEntries(
    ["time", "angle", "zoom", "aspect", "scale", "s", "h", "px"].map((k) => [
      k,
      { value: 0 },
    ]),
  );
  uniforms.s.value = 1;
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthTest: false,
    blending: T.AdditiveBlending,
    vertexShader: `attribute vec3 galaxy,heart,tint;attribute float size;
uniform float time,angle,zoom,aspect,scale,s,h,px;varying vec3 c;
void main(){
 float l=1.-s-h;
 vec3 p=position;
 p.xz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p.xz;
 p.y+=.006*sin(time+p.x*20.);
 vec3 a=p*scale/(1.-p.z*.29);
 vec3 b=galaxy;b.xy+=.025*vec2(sin(time*.25+b.z*4.),cos(time*.18+b.x*6.));
 float d=1./(1.16-.54*b.z);
 b.xy*=1.95*d*vec2(aspect,1.);
 vec3 m=heart*(.93+.065*pow(abs(sin(time*3.3)),9.))*min(.96,aspect)*vec3(1.,1.,1.);
 m.x+=.16*m.z*sin(time);
 vec3 pos=a*l+b*s+m*h;
 pos.xy+=galaxy.xy*sin(s*3.14159)*.28;
 gl_Position=vec4(pos.x/aspect*zoom,(pos.y*zoom-.045+ .09*(l+h)),0.,1.);
 float q=galaxy.x*546.;
 float pulse=.62+.38*sin(q+time*(1.5+galaxy.z));
 c=(tint*l+vec3(.64,.83,1.)*s*(.47+.64*d)+vec3(1.,.10+.35*abs(heart.z),.22)*h)*pulse;
 gl_PointSize=px*max(1.,(l*size+h*3.9+s*(1.+2.6*pow(abs(sin(q)),16.)+.75*d))*sqrt(zoom))*(1.+.4*pulse);
}`,
    fragmentShader: `varying vec3 c;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(c,exp(-4.5*r*r)*.86);}`,
  });
  let points = new T.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  if (!renderer)
    renderer = canvasRenderer(
      canvas,
      positions,
      heart,
      galaxy,
      colors,
      sizes,
      uniforms,
    );
  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
    renderer.setSize(innerWidth, innerHeight);
  }
  resize();
  addEventListener("resize", resize);
  return (t, mode, angle, zoom, dt) => {
    let a = innerWidth / innerHeight,
      scale = Math.min(0.82, 1.37 * a);
    for (let [key, v] of Object.entries({
      time: t,
      angle,
      zoom,
      aspect: a,
      scale,
      px: renderer.getPixelRatio() * Math.min(1.35, innerHeight / 750),
    }))
      uniforms[key].value = v;
    for (let [key, target] of [
      ["s", "space"],
      ["h", "heart"],
    ])
      uniforms[key].value +=
        ((mode === target ? 1 : 0) - uniforms[key].value) *
        (1 - Math.exp(-dt * 2.6));
    renderer.render(scene, cam);
    return [
      1 - uniforms.s.value - uniforms.h.value,
      innerHeight * (0.4775 - 0.46 * scale * zoom),
      uniforms.s.value,
    ];
  };
}

// Keep the original canvas as the pointer target even if WebGL partially initialized.
function canvasRenderer(target, tree, heart, space, colors, sizes, u) {
  const canvas = document.createElement("canvas");
  canvas.style.pointerEvents = "none";
  target.before(canvas);
  const ctx = canvas.getContext("2d");
  const palette = sizes.map((_, i) =>
    colors[3 * i] === 1
      ? colors[3 * i + 1] < 0.1
        ? "#ff1528"
        : "#ffca54"
      : colors[3 * i + 1] > 0.65
        ? "#57ffc1"
        : "#0bb373",
  );
  return {
    setPixelRatio() {},
    getPixelRatio: () => 1,
    setSize(w, h) {
      canvas.width = w;
      canvas.height = h;
      ctx.globalCompositeOperation = "lighter";
    },
    render() {
      const w = canvas.width,
        h = canvas.height,
        t = u.time.value,
        s = u.s.value,
        b = u.h.value,
        l = 1 - s - b,
        sin = Math.sin(u.angle.value),
        cos = Math.cos(u.angle.value),
        zoom = u.zoom.value,
        beat = Math.min(w, h) * (0.45 + 0.035 * Math.sin(t * 6.6)) * zoom * b,
        cx = w / 2,
        cy = h * (0.4775 + 0.045 * s),
        r = h * 0.5 * u.scale.value * l * zoom,
        sizeScale = Math.sqrt(zoom) * Math.min(1.3, h / 750);
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < sizes.length; i++) {
        let j = i * 3,
          x = tree[j],
          z = tree[j + 2],
          depth = r / (1 - 0.29 * (x * sin + z * cos));
        const d = (zoom * s) / (1.16 - 0.54 * space[j + 2]);
        const px =
          cx +
          (x * cos - z * sin) * depth +
          beat * heart[j] +
          w * d * (space[j] + 0.025 * Math.sin(t * 0.25 + space[j + 2] * 4));
        const py =
          cy -
          tree[j + 1] * depth -
          beat * heart[j + 1] -
          h * d * (space[j + 1] + 0.025 * Math.cos(t * 0.18 + space[j] * 6));
        if (px < 0 || px > w || py < 0 || py > h) continue;
        const pulse =
          0.56 + 0.39 * Math.sin(space[j] * 546 + t * (1.5 + space[j + 2]));
        const size = Math.max(
          0.8,
          sizeScale *
            (l * sizes[i] * 0.65 + b * 2.15 + s * (1 + space[j + 2] * 0.75)),
        );
        ctx.globalAlpha = pulse;
        ctx.fillStyle = b > 0.5 ? "#ff234e" : s > 0.5 ? "#aacfff" : palette[i];
        ctx.fillRect(px - size / 2, py - size / 2, size, size);
        if (size > 2.6 || i % 12 === 0) {
          ctx.globalAlpha = pulse * 0.075;
          ctx.fillRect(px - size * 1.5, py - size * 1.5, size * 3, size * 3);
        }
      }
    },
  };
}
