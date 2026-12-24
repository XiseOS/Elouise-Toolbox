// The drawings on Elouise's sheet, alive: cloth and leaves sway, smoke climbs, petals hang in the air, bone fingers stir, and
// passing the pointer over one stirs the air. One small WebGL canvas bends the painted drawings (assets/sheet/*-dark.webp and
// -light.webp) a few pixels; nothing is drawn by the shader itself. Without WebGL the still drawings stay (CSS background).

// For each drawing up to four soft ellipses that move: [x, y, width, height, how far, ripple, speed, kind], in shares of the
// picture. Kind 0 sways from side to side, 1 is smoke (the ripple climbs), 2 floats as one piece, 3 is fingers.
const MOVES = {
    lotus: [[.5, .02, 1.3, .62, .026, 3, .8, 0], [.22, .45, .5, .24, .02, 4, .7, 0], [.74, .4, .3, .2, .024, 4, .9, 0], [.5, 1, .9, .24, .006, 6, .6, 0]],
    hand: [[.5, 0, 1.2, .62, .026, 5.5, .8, 3]],
    scythe: [[.48, .58, .2, .22, .035, 7, 1.2, 0]],
    satchel: [[.69, 0, .55, .44, .022, 3, .9, 0]],
    book: [[.53, .1, .45, .6, .034, 8, 1.1, 1]],
    needle: [[.17, .4, .25, .34, .02, 5, .8, 0], [.5, .83, .2, .2, .012, 5, .7, 0], [.845, .69, .1, .13, .022, 14, .9, 1]],
    quill: [[1, 0, 1.15, 1.15, .02, 3, .8, 0]],
    raven: [],
    veil: [[.5, 1.05, 1.1, .95, .02, 5, 1, 0], [.22, .2, .26, .32, .026, 8, 1.1, 1], [.92, .4, .26, .28, .022, 6, 1.1, 0]],
    willow: [[.6, .3, .68, .42, .016, 5, .8, 0]],
    compass: [],
    petals: [[.4, .1, .7, .38, .01, 3, .8, 0], [.8, .57, .24, .22, .024, 0, .7, 2], [.61, .74, .18, .2, .03, 0, .9, 2], [.38, .9, .22, .14, .03, 0, .6, 2]]
};
const PAD = .07, FRAME = 1000 / 40;

const VERTEX = `#version 300 es
in vec2 at; out vec2 uv; uniform float pad;
void main() { uv = vec2(at.x, 1. - at.y) * (1. + 2. * pad) - pad; gl_Position = vec4(at * 2. - 1., 0., 1.); }`;
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv; out vec4 ink;
uniform sampler2D art; uniform float now, air, tall; uniform vec4 where[4], how[4];
void main() {
    vec2 p = uv;
    for (int i = 0; i < 4; i++) {
        float far = how[i].x; if (far == 0.) continue;
        vec2 from = (uv - where[i].xy) / where[i].zw;
        float w = clamp(1. - dot(from, from), 0., 1.); w *= w * (3. - 2. * w);
        float k = how[i].y, t = now * how[i].z;
        vec2 go;
        if (how[i].w < .5) go = vec2(sin(t - uv.y * k + uv.x * 1.7) + .35 * sin(t * 1.9 - uv.y * k * 1.7 + 2.), .4 * sin(t * .83 + uv.x * k + 1.1));
        else if (how[i].w < 1.5) go = vec2(sin(t * 1.3 + uv.y * k) * .8 + .45 * sin(t * 2.1 + uv.y * k * 1.8 + 1.), .25 * sin(t + uv.x * k));
        else if (how[i].w < 2.5) go = vec2(sin(t + where[i].x * 9.), .8 * sin(t * .74 + where[i].y * 7.));
        else go = vec2(.25 * sin(t * .6 + uv.x * k), -.5 - .5 * sin(t - uv.x * k));
        go.x += air * (how[i].w > 2.5 ? .5 : 1.6);
        p -= go * far * w * vec2(1., tall);
    }
    vec4 c = texture(art, p) * step(0., p.x) * step(p.x, 1.) * step(0., p.y) * step(p.y, 1.);
    ink = c * (.94 + .06 * sin(now * .7 - uv.x * 3.1 - uv.y * 2.3));          // the wash pools and thins a little
}`;

let gl = null, dead = false, spots = null, sheet = null, frame = 0, last = 0, air = 0, push = 0;
const pictures = new Map();

function start() {
    if (gl || dead) return gl;
    const canvas = document.createElement("canvas");
    gl = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
    const program = gl?.createProgram();
    for (const [kind, text] of gl ? [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] : []) {
        const part = gl.createShader(kind);
        gl.shaderSource(part, text);
        gl.compileShader(part);
        gl.attachShader(program, part);
    }
    if (gl) gl.linkProgram(program);
    if (!gl || !gl.getProgramParameter(program, gl.LINK_STATUS)) { dead = true; gl = null; return null; }
    canvas.addEventListener("webglcontextlost", () => { dead = true; gl = null; pictures.clear(); rest(); }, { once: true });
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "at");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    spots = Object.fromEntries(["pad", "now", "air", "tall", "where", "how"].map(n => [n, gl.getUniformLocation(program, n)]));
    return gl;
}

function pictureOf(url) {
    if (!pictures.has(url)) {
        const picture = { ready: false }, img = new Image();
        pictures.set(url, picture);
        img.onload = () => {
            if (!gl) return;
            Object.assign(picture, { texture: gl.createTexture(), width: img.width, height: img.height, ready: true });
            gl.bindTexture(gl.TEXTURE_2D, picture.texture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        };
        img.src = url;
    }
    return pictures.get(url);
}

function paint(spot, now) {
    const { offsetWidth: w, offsetHeight: h } = spot, moves = MOVES[spot.dataset.ink];
    if (!w || !h || !moves) return;
    const picture = pictureOf(`${spot.dataset.art}${spot.dataset.ink}-${spot.closest(".elouise-sheet").classList.contains("elo-night") ? "dark" : "light"}.webp`);
    if (!picture.ready) return;
    let view = spot.firstElementChild;
    if (!view) { view = document.createElement("canvas"); spot.append(view); }
    // The same place the still drawing has: as large as fits, in the corner or the middle.
    const size = Math.min(w / picture.width, h / picture.height), pw = picture.width * size, ph = picture.height * size, sharp = Math.min(2, devicePixelRatio || 1);
    const corner = spot.classList.contains("elo-study"), x = corner ? w - pw : (w - pw) / 2, y = corner ? h - ph : (h - ph) / 2;
    const cw = Math.round(pw * (1 + 2 * PAD) * sharp), ch = Math.round(ph * (1 + 2 * PAD) * sharp), kind = [cw, ch, x, y].join();
    if (spot.dataset.kind !== kind) {
        spot.dataset.kind = kind;
        view.width = cw;
        view.height = ch;
        view.style.cssText = `left: ${x - pw * PAD}px; top: ${y - ph * PAD}px; width: ${pw * (1 + 2 * PAD)}px; height: ${ph * (1 + 2 * PAD)}px`;
    }
    if (gl.canvas.width < cw || gl.canvas.height < ch) { gl.canvas.width = Math.max(gl.canvas.width, cw); gl.canvas.height = Math.max(gl.canvas.height, ch); }
    const four = (from, to) => new Float32Array([0, 1, 2, 3].flatMap(i => moves[i]?.slice(from, to) ?? [0, 0, 1, 1].map((n, k) => (from ? 0 : n))));
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, picture.texture);
    gl.uniform1f(spots.pad, PAD);
    gl.uniform1f(spots.now, now / 1000 % 10000);
    gl.uniform1f(spots.air, air);
    gl.uniform1f(spots.tall, picture.width / picture.height);
    gl.uniform4fv(spots.where, four(0, 4));
    gl.uniform4fv(spots.how, four(4, 8));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const g = view.getContext("2d");
    g.clearRect(0, 0, cw, ch);
    g.drawImage(gl.canvas, 0, gl.canvas.height - ch, cw, ch, 0, 0, cw, ch);
    spot.classList.add("living");
}

function loop(now) {
    if (!sheet?.isConnected || !gl) return rest();
    frame = requestAnimationFrame(loop);
    if (now - last < FRAME - 2 || document.hidden || sheet.classList.contains("minimized")) return;
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    push += (-air * 9 - push * 2.6) * dt;                                      // the air settles like a slow spring
    air += push * dt;
    for (const root of [sheet, ...document.querySelectorAll(".elo-copy")])       // the copy: while the page turns
        for (const spot of root.querySelectorAll(".sheet-content > .tab.active .elo-ink")) paint(spot, now);
}

/** Let the drawings on this sheet move. Safe to call again after every redraw. */
export function enliven(root) {
    sheet = root;
    if (!start() || frame) return;
    last = performance.now();
    frame = requestAnimationFrame(loop);
}

/** Stop, and show the still drawings again. */
export function rest() {
    cancelAnimationFrame(frame);
    frame = 0;
    sheet?.querySelectorAll(".elo-ink.living").forEach(n => { n.classList.remove("living"); n.replaceChildren(); delete n.dataset.kind; });
    sheet = null;
}

/** A breath of air through the drawings: to the right above 0, to the left below. */
export function breathe(strength) {
    push = Math.max(-4.5, Math.min(4.5, push + strength));
}
