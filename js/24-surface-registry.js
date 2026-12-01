/* =========================================================================================
 * DANH SÁCH SURFACE (tự nhiên / thiết kế) — dùng để gắn cho mạng lưới cấp thoát nước
 *
 *  - "Surface tự nhiên": đăng ký tự động mỗi khi tạo Surface từ điểm cao độ (TIN, cao độ thật).
 *  - "Surface thiết kế": tạo từ mặt trên của Corridor sau khi thiết kế (bấm "Tạo Surface thiết kế từ Corridor"
 *    trong bảng Surface). Dùng làm cao độ nền hoàn thiện / đỉnh ga / via hè.
 *  Mỗi Surface lưu tam giác (x,y,z thật) + lưới chỉ mục không gian để tra cao độ nhanh tại (x,y).
 * ========================================================================================= */
let surfaceRegistry = [];   // { id, name, kind:'natural'|'design', source, tris:Float32Array, bbox, grid }
let srfIdCounter = 1;

function srfBuildIndex(s) {
    const t = s.tris, n = t.length / 9;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < t.length; i += 3) { const x = t[i], y = t[i + 1]; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    s.bbox = { minX, minY, maxX, maxY };
    const w = Math.max(maxX - minX, 1e-6), h = Math.max(maxY - minY, 1e-6);
    let cell = Math.sqrt(w * h / Math.max(1, n / 2));
    cell = Math.max(cell, Math.max(w, h) / 3000, 1e-6);
    const nx = Math.min(3000, Math.ceil(w / cell) + 1), ny = Math.min(3000, Math.ceil(h / cell) + 1);
    const cw = w / nx, ch = h / ny, cells = new Map();
    for (let k = 0; k < n; k++) {
        const b = k * 9;
        const x0 = Math.min(t[b], t[b + 3], t[b + 6]), x1 = Math.max(t[b], t[b + 3], t[b + 6]);
        const y0 = Math.min(t[b + 1], t[b + 4], t[b + 7]), y1 = Math.max(t[b + 1], t[b + 4], t[b + 7]);
        const i0 = Math.max(0, Math.floor((x0 - minX) / cw)), i1 = Math.min(nx - 1, Math.floor((x1 - minX) / cw));
        const j0 = Math.max(0, Math.floor((y0 - minY) / ch)), j1 = Math.min(ny - 1, Math.floor((y1 - minY) / ch));
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const key = i * 4096 + j; let a = cells.get(key); if (!a) cells.set(key, a = []); a.push(k); }
    }
    s.grid = { cells, nx, ny, cw, ch };
}
function srfRegister(name, kind, source, tris) {
    surfaceRegistry = surfaceRegistry.filter(s => !(s.source === source && source !== 'manual' && s.name === name));
    const s = { id: srfIdCounter++, name, kind, source, tris };
    srfBuildIndex(s);
    surfaceRegistry.push(s);
    return s;
}
/** Cao độ thật của Surface s tại (x,y); null nếu nằm ngoài. */
function srfSample(s, x, y) {
    if (!s) return null;
    const b = s.bbox;
    if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) return null;
    const g = s.grid, i = Math.min(g.nx - 1, Math.floor((x - b.minX) / g.cw)), j = Math.min(g.ny - 1, Math.floor((y - b.minY) / g.ch));
    const list = g.cells.get(i * 4096 + j);
    if (!list) return null;
    const t = s.tris;
    for (let q = 0; q < list.length; q++) {
        const o = list[q] * 9;
        const ax = t[o], ay = t[o + 1], az = t[o + 2], bx = t[o + 3], by = t[o + 4], bz = t[o + 5], cx = t[o + 6], cy = t[o + 7], cz = t[o + 8];
        const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
        if (Math.abs(d) < 1e-12) continue;
        const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d, w = 1 - u - v;
        if (u >= -1e-9 && v >= -1e-9 && w >= -1e-9) return u * az + v * bz + w * cz;
    }
    return null;
}
const srfByName = name => surfaceRegistry.find(s => s.name === name) || null;
const srfNames = kind => surfaceRegistry.filter(s => !kind || s.kind === kind).map(s => s.name);

// ---- Surface tự nhiên: đăng ký từ Surface hiện hành (TIN từ điểm cao độ) ----
function srfRegisterFromCurrent() {
    surfaceRegistry = surfaceRegistry.filter(s => s.source !== 'points');
    if (!currentSurface || !currentSurface.userData.triangulation) return;
    const { points, triangles } = currentSurface.userData.triangulation;
    const arr = new Float32Array(triangles.length * 9);
    triangles.forEach((tri, k) => tri.forEach((vi, q) => { const p = points[vi]; arr[k * 9 + q * 3] = p.x; arr[k * 9 + q * 3 + 1] = p.y; arr[k * 9 + q * 3 + 2] = p.z; }));
    srfRegister('Surface tự nhiên', 'natural', 'points', arr);
}
(function wrapSurfaceFns() {
    const create = createSurfaceFromPoints, remove = removeSurface;
    createSurfaceFromPoints = function () { create(); srfRegisterFromCurrent(); srfRenderList(); if (typeof pnRefresh === 'function' && pipeNets.length) pnRefresh(); };
    removeSurface = function () { remove(); surfaceRegistry = surfaceRegistry.filter(s => s.source !== 'points'); srfRenderList(); };
})();

// ---- Surface thiết kế: từ mặt trên của Corridor ----
function srfCreateDesignFromCorridors() {
    const cors = [];
    entities.forEach(e => { if (e.type === 'CORRIDOR' && e.object.userData.designTris && e.object.userData.designTris.length) cors.push(e); });
    if (!cors.length) { setCommandText('Command: Chưa có Corridor nào (hoặc cần rebuild Corridor để lưu mặt thiết kế). Hãy tạo Corridor trước.'); return null; }
    const sel = cors.filter(e => selectedIds.has(e.id));
    const use = sel.length ? sel : cors;
    let total = 0; use.forEach(e => { total += e.object.userData.designTris.length; });
    const merged = new Float32Array(total); let off = 0;
    use.forEach(e => { merged.set(e.object.userData.designTris, off); off += e.object.userData.designTris.length; });
    const names = use.map(e => (e.object.userData.corridorInfo || {}).alignmentName || ('Corridor ' + e.id)).join(', ');
    const name = 'Thiết kế — ' + (names.length > 40 ? names.slice(0, 37) + '…' : names);
    surfaceRegistry = surfaceRegistry.filter(s => !(s.kind === 'design' && s.name === name));
    const s = srfRegister(name, 'design', 'corridor', merged);
    srfRenderList();
    if (typeof pnRefresh === 'function' && pipeNets.length) pnRefresh();
    setCommandText(`Command: Đã tạo Surface thiết kế "${name}" từ ${use.length} Corridor (${(merged.length / 9).toLocaleString()} tam giác). Chọn nó trong bảng quản lý mạng lưới (Surface thiết kế).`);
    return s;
}
function srfRenderList() {
    const el = document.getElementById('surface-registry-list');
    if (!el) return;
    if (!surfaceRegistry.length) { el.innerHTML = '<div style="color:#888;">Chưa có Surface nào được đăng ký để gắn cho mạng lưới.</div>'; return; }
    el.innerHTML = '<div style="color:#7fffd4; margin-bottom:2px;">Surface có thể gắn cho mạng lưới:</div>' + surfaceRegistry.map(s =>
        `<div>${s.kind === 'natural' ? '🟤' : '🟢'} <b>${s.name}</b> — ${s.kind === 'natural' ? 'tự nhiên' : 'thiết kế'}, ${(s.tris.length / 9).toLocaleString()} tam giác ` +
        `<span style="cursor:pointer;color:#ff7b6b" title="Xoá" onclick="surfaceRegistry = surfaceRegistry.filter(x => x.id !== ${s.id}); srfRenderList();">🗑</span></div>`).join('');
}
const _origRenderSurfacePanel = renderSurfacePanel;
renderSurfacePanel = function () { _origRenderSurfacePanel(); srfRenderList(); };
