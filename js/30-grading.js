/* =========================================================================================
 * SAN NỀN THEO LƯỚI Ô VUÔNG (kiểu Việt Nam)
 *
 *  - Khu san nền: biên dự án (đa giác kín) + lưới ô vuông/chữ nhật (cạnh ô, góc xoay lưới, dịch gốc).
 *  - Mỗi nút lưới có: cao độ tự nhiên (từ Surface tự nhiên hoặc nhập tay), cao độ thiết kế (mặt phẳng nằm ngang, mặt nghiêng,
 *    Surface thiết kế hoặc nhập tay) và chênh cao = thiết kế − tự nhiên (dương = đắp, âm = đào).
 *  - Mỗi ô (cắt theo biên dự án): diện tích đào/đắp, chênh cao trung bình đào/đắp, khối lượng đào/đắp = ∫ chênh cao dA
 *    (nội suy song tuyến giữa 4 nút; ô cùng dấu: V = F × h_tb chính xác; ô lẫn đào-đắp: tích phân số, tách riêng đào và đắp).
 *  - Tổng hợp theo cột, bóc hữu cơ (bề dày × diện tích), hệ số đầm nén K.
 *  - Tên ô: chữ cái hàng (từ Nam lên Bắc) + số cột (từ Tây sang Đông), VD "E8".
 *  Mặt bằng: lưới, biên, mỗi ô có vòng tròn ghi (diện tích / chênh cao / khối lượng), nhãn cao độ tự nhiên (tím) & thiết kế (đỏ) tại nút.
 *  Bảng, mặt cắt, xuất CSV: xem js/31-grading-ui.js.
 * ========================================================================================= */

let gradingZones = [];
let grGroup = null;
let grIdCounter = 1;
let grMgr = null;       // khu đang xem trong bảng quản lý
const GR_COLORS = { grid: 0xdddddd, boundary: 0x00ff00, area: 0x33ff33, h: 0xffffff, vol: 0x00ffff, circle: 0xffff00, cut: 0xff2a2a, exist: 0xff33ff, design: 0xff5050, name: 0xffffff };

function grNewZone(boundary, o) {
    o = o || {};
    const z = Object.assign({
        id: grIdCounter++, name: 'Khu ' + (gradingZones.length + 1), boundary: boundary.map(p => ({ x: p.x, y: p.y })),
        cellX: 10, cellY: 10, theta: 0, shiftU: 0, shiftV: 0,
        natSurface: '', designMode: 'flat', designZ: 0, planeZ0: 0, slopeX: 0, slopeY: 0, finSurface: '', baseGround: 0,
        K: 1, organic: { t: 0.2, basis: 'all' }, rowStart: 'A', colStart: 1, overrides: {}, showNodes: true, showLabels: true, labelAuto: true, visible: true
    }, o);
    gradingZones.push(z);
    return z;
}
function grDeleteZone(z) { gradingZones = gradingZones.filter(q => q !== z); if (grMgr === z) grMgr = gradingZones[0] || null; }

// ------------------------------------------------------------------------------------------
// 1) Hình học
// ------------------------------------------------------------------------------------------
function grFrame(z) {
    const th = z.theta * Math.PI / 180, c = Math.cos(th), s = Math.sin(th);
    let cx = 0, cy = 0; z.boundary.forEach(p => { cx += p.x; cy += p.y; }); cx /= z.boundary.length; cy /= z.boundary.length;
    let minU = Infinity, minV = Infinity;
    z.boundary.forEach(p => { const u = (p.x - cx) * c + (p.y - cy) * s, v = -(p.x - cx) * s + (p.y - cy) * c; if (u < minU) minU = u; if (v < minV) minV = v; });
    const u0 = minU + (z.shiftU || 0), v0 = minV + (z.shiftV || 0);
    return { c, s, ox: cx + u0 * c - v0 * s, oy: cy + u0 * s + v0 * c };
}
const grToLocal = (F, p) => [(p.x - F.ox) * F.c + (p.y - F.oy) * F.s, -(p.x - F.ox) * F.s + (p.y - F.oy) * F.c];
const grToWorld = (F, u, v) => ({ x: F.ox + u * F.c - v * F.s, y: F.oy + u * F.s + v * F.c });

function grPolyArea(pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
function grPolyCentroid(pts) {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length], f = p[0] * q[1] - q[0] * p[1]; a += f; cx += (p[0] + q[0]) * f; cy += (p[1] + q[1]) * f; }
    if (Math.abs(a) < 1e-12) { const n = pts.length; return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n]; }
    return [cx / (3 * a), cy / (3 * a)];
}
/** Cắt đa giác (Sutherland–Hodgman) theo hình chữ nhật [u0,u1]×[v0,v1]. */
function grClipRect(poly, u0, v0, u1, v1) {
    const edges = [
        { ax: 0, lim: u0, keep: p => p[0] >= u0 - 1e-12 }, { ax: 0, lim: u1, keep: p => p[0] <= u1 + 1e-12 },
        { ax: 1, lim: v0, keep: p => p[1] >= v0 - 1e-12 }, { ax: 1, lim: v1, keep: p => p[1] <= v1 + 1e-12 }
    ];
    let out = poly;
    for (const e of edges) {
        const inp = out; out = [];
        if (!inp.length) break;
        for (let i = 0; i < inp.length; i++) {
            const a = inp[i], b = inp[(i + 1) % inp.length], ia = e.keep(a), ib = e.keep(b);
            if (ia) out.push(a);
            if (ia !== ib) {
                const t = (e.lim - a[e.ax]) / (b[e.ax] - a[e.ax]);
                out.push(e.ax === 0 ? [e.lim, a[1] + t * (b[1] - a[1])] : [a[0] + t * (b[0] - a[0]), e.lim]);
            }
        }
    }
    return out;
}
function grTriangulate(poly) {
    try {
        const idx = THREE.ShapeUtils.triangulateShape(poly.map(p => new THREE.Vector2(p[0], p[1])), []);
        if (idx && idx.length) return idx;
    } catch (e) { /* rơi xuống quạt tam giác */ }
    const r = []; for (let i = 1; i + 1 < poly.length; i++) r.push([0, i, i + 1]); return r;
}

// ------------------------------------------------------------------------------------------
// 2) Cao độ nút lưới
// ------------------------------------------------------------------------------------------
function grDesignZ(z, x, y) {
    if (z.designMode === 'surface' && z.finSurface && typeof srfByName === 'function') {
        const v = srfSample(srfByName(z.finSurface), x, y);
        if (v !== null && v !== undefined) return v;
    }
    if (z.designMode === 'plane') {
        let cx = 0, cy = 0; z.boundary.forEach(p => { cx += p.x; cy += p.y; }); cx /= z.boundary.length; cy /= z.boundary.length;
        return z.planeZ0 + (z.slopeX || 0) / 100 * (x - cx) + (z.slopeY || 0) / 100 * (y - cy);
    }
    return z.designZ;
}
const grLetters = (start, k) => { // A..Z, AA..AZ, ...
    let n = (start.toUpperCase().charCodeAt(0) - 65) + k, s = '';
    do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
    return s;
};

// ------------------------------------------------------------------------------------------
// 3) Tính toán
// ------------------------------------------------------------------------------------------
function grCompute(z) {
    const F = grFrame(z), ax = z.cellX, ay = z.cellY, B = z.boundary.map(p => grToLocal(F, p));
    let bu0 = Infinity, bu1 = -Infinity, bv0 = Infinity, bv1 = -Infinity;
    B.forEach(p => { bu0 = Math.min(bu0, p[0]); bu1 = Math.max(bu1, p[0]); bv0 = Math.min(bv0, p[1]); bv1 = Math.max(bv1, p[1]); });
    const i0 = Math.floor(bu0 / ax + 1e-9), i1 = Math.ceil(bu1 / ax - 1e-9), j0 = Math.floor(bv0 / ay + 1e-9), j1 = Math.ceil(bv1 / ay - 1e-9);
    const calc = { F, i0, i1, j0, j1, nodes: new Map(), cells: [], columns: new Map(), warn: [] };
    // ---- nút ----
    const natP = { natSurface: z.natSurface };
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const w = grToWorld(F, i * ax, j * ay), key = i + ',' + j, ov = z.overrides[key] || {};
        let ex = ov.exist !== undefined ? ov.exist : pnNaturalZ(natP, w.x, w.y);
        const ds = ov.design !== undefined ? ov.design : grDesignZ(z, w.x, w.y);
        calc.nodes.set(key, { i, j, x: w.x, y: w.y, exist: ex === undefined ? null : ex, design: ds, ovExist: ov.exist !== undefined, ovDesign: ov.design !== undefined });
    }
    // nút nằm ngoài phạm vi Surface: lấy trung bình các nút lân cận đã có, không có thì dùng "nền mặc định"
    for (let pass = 0; pass < 6; pass++) {
        let missing = 0;
        calc.nodes.forEach(n => {
            if (n.exist !== null) return;
            const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([di, dj]) => calc.nodes.get((n.i + di) + ',' + (n.j + dj))).filter(q => q && q.exist !== null && !q.filled);
            if (nb.length) { n.exist = nb.reduce((s, q) => s + q.exist, 0) / nb.length; n.filled = true; } else missing++;
        });
        if (!missing) break;
    }
    let anyFilled = false;
    calc.nodes.forEach(n => { if (n.exist === null) { n.exist = z.baseGround || 0; n.filled = true; } if (n.filled) anyFilled = true; n.d = n.design - n.exist; });
    if (anyFilled) calc.warn.push('Có nút nằm ngoài phạm vi Surface tự nhiên — cao độ được nội suy từ nút lân cận hoặc lấy "nền mặc định".');
    // ---- ô ----
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
        const u0 = i * ax, v0 = j * ay, clip = grClipRect(B, u0, v0, u0 + ax, v0 + ay);
        if (clip.length < 3) continue;
        const area = Math.abs(grPolyArea(clip));
        if (area < 1e-4) continue;
        const n00 = calc.nodes.get(i + ',' + j), n10 = calc.nodes.get((i + 1) + ',' + j), n01 = calc.nodes.get(i + ',' + (j + 1)), n11 = calc.nodes.get((i + 1) + ',' + (j + 1));
        const d00 = n00.d, d10 = n10.d, d01 = n01.d, d11 = n11.d;
        const f = (u, v) => { const s = (u - u0) / ax, t = (v - v0) / ay; return d00 * (1 - s) * (1 - t) + d10 * s * (1 - t) + d01 * (1 - s) * t + d11 * s * t; };
        const mn = Math.min(d00, d10, d01, d11), mx = Math.max(d00, d10, d01, d11), mixed = mn < -1e-9 && mx > 1e-9;
        let fillA = 0, cutA = 0, fillV = 0, cutV = 0;
        const tris = grTriangulate(clip);
        tris.forEach(([a, b, c]) => {
            const P = [clip[a], clip[b], clip[c]];
            const sub = (p, q, r, depth) => {
                const A = Math.abs(((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])) / 2);
                if (A < 1e-12) return;
                if (!mixed || depth === 0) {
                    const m1 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], m2 = [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2], m3 = [(r[0] + p[0]) / 2, (r[1] + p[1]) / 2];
                    const h = [f(...m1), f(...m2), f(...m3)];
                    if (!mixed) { const I = A / 3 * (h[0] + h[1] + h[2]); if (mn >= -1e-9) { fillA += A; fillV += I; } else { cutA += A; cutV += -I; } return; }
                    const cen = f((p[0] + q[0] + r[0]) / 3, (p[1] + q[1] + r[1]) / 3);
                    const pos = A / 3 * h.reduce((s2, v2) => s2 + Math.max(v2, 0), 0), neg = A / 3 * h.reduce((s2, v2) => s2 + Math.max(-v2, 0), 0);
                    fillV += pos; cutV += neg; if (cen >= 0) fillA += A; else cutA += A; return;
                }
                const mab = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], mbc = [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2], mca = [(r[0] + p[0]) / 2, (r[1] + p[1]) / 2];
                sub(p, mab, mca, depth - 1); sub(mab, q, mbc, depth - 1); sub(mca, mbc, r, depth - 1); sub(mab, mbc, mca, depth - 1);
            };
            sub(P[0], P[1], P[2], mixed ? 4 : 0);
        });
        const cen = grPolyCentroid(clip), cw = grToWorld(calc.F, cen[0], cen[1]);
        const col = (z.colStart || 1) + (i - i0), row = grLetters(z.rowStart || 'A', j - j0);
        const cell = { name: row + col, i, j, col, rowName: row, area, fillArea: fillA, cutArea: cutA, fillVol: fillV, cutVol: cutV,
            fillH: fillA > 1e-9 ? fillV / fillA : 0, cutH: cutA > 1e-9 ? cutV / cutA : 0, full: Math.abs(area - ax * ay) < 0.005, cx: cw.x, cy: cw.y,
            poly: clip.map(p => grToWorld(calc.F, p[0], p[1])), mixed, corners: [d00, d10, d01, d11] };
        calc.cells.push(cell);
        let c = calc.columns.get(col); if (!c) calc.columns.set(col, c = { col, area: 0, fillArea: 0, cutArea: 0, fillVol: 0, cutVol: 0 });
        c.area += area; c.fillArea += fillA; c.cutArea += cutA; c.fillVol += fillV; c.cutVol += cutV;
    }
    calc.cells.sort((a, b) => a.j - b.j || a.i - b.i);
    const sum = k => calc.cells.reduce((s, c) => s + c[k], 0);
    calc.total = { area: sum('area'), fillArea: sum('fillArea'), cutArea: sum('cutArea'), fillVol: sum('fillVol'), cutVol: sum('cutVol') };
    const orgArea = z.organic.basis === 'fill' ? calc.total.fillArea : calc.total.area;
    calc.organic = { t: z.organic.t, area: orgArea, vol: orgArea * z.organic.t };
    calc.fillVolK = calc.total.fillVol * (z.K || 1);
    z.calc = calc;
    return calc;
}

// ------------------------------------------------------------------------------------------
// 3b) Bố trí nhãn (vòng tròn) không chồng nhau
// ------------------------------------------------------------------------------------------
function grPointInPoly(x, y, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
}
/** Điểm gần nhất trên biên + hướng ra ngoài (n) và hướng tiếp tuyến (t). */
function grNearestOnBoundary(poly, x, y) {
    let best = null;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length], dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-12;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L2)), qx = a.x + t * dx, qy = a.y + t * dy, d = Math.hypot(qx - x, qy - y);
        if (!best || d < best.d) best = { d, x: qx, y: qy, ex: dx / Math.sqrt(L2), ey: dy / Math.sqrt(L2) };
    }
    let nx = best.x - x, ny = best.y - y; const L = Math.hypot(nx, ny);
    if (L > 1e-6) { nx /= L; ny /= L; } else { nx = best.ey; ny = -best.ex; if (grPointInPoly(best.x + nx * 0.01, best.y + ny * 0.01, poly)) { nx = -nx; ny = -ny; } }
    if (grPointInPoly(x, y, poly) === false && L > 1e-6) { nx = -nx; ny = -ny; } // tâm ô nằm ngoài biên: "ra ngoài" là đi xa biên
    return { x: best.x, y: best.y, nx, ny, tx: -ny, ty: nx };
}
/**
 * Vị trí vòng tròn của từng ô: ô lớn đặt tại trọng tâm; ô nhỏ ven biên mà vòng sẽ đè lên vòng khác thì được đưa RA NGOÀI biên
 * (sát biên, trượt dọc biên khi cần) kèm đường dẫn nối về ô. Trả về Map(cell -> {x, y, leader}).
 */
function grLabelLayout(z, C, rr) {
    const res = new Map(), placed = [], gap = rr * 0.14;
    const free = (x, y) => placed.every(p => Math.hypot(p.x - x, p.y - y) >= p.r + rr + gap);
    C.cells.slice().sort((a, b) => b.area - a.area).forEach(c => {
        if (z.labelAuto === false || free(c.cx, c.cy)) { res.set(c, { x: c.cx, y: c.cy, leader: false }); placed.push({ x: c.cx, y: c.cy, r: rr }); return; }
        const q = grNearestOnBoundary(z.boundary, c.cx, c.cy);
        let best = null;
        for (let k = 0; k < 10 && !best; k++) for (const m of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6]) {
            const d = rr * (1.2 + 0.6 * k), sft = m * rr * 1.05, x = q.x + q.nx * d + q.tx * sft, y = q.y + q.ny * d + q.ty * sft;
            if (free(x, y) && !grPointInPoly(x, y, z.boundary)) { best = { x, y, leader: true }; break; }
        }
        if (!best) best = { x: c.cx, y: c.cy, leader: false };
        res.set(c, best); placed.push({ x: best.x, y: best.y, r: rr });
    });
    return res;
}

// ------------------------------------------------------------------------------------------
// 4) Đồ hoạ mặt bằng
// ------------------------------------------------------------------------------------------
function grRebuildGraphics() {
    if (!grGroup) { grGroup = new THREE.Group(); grGroup.name = 'grading'; scene.add(grGroup); }
    while (grGroup.children.length) {
        const c = grGroup.children.pop();
        c.traverse && c.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
    }
    const h = pnTextH();
    gradingZones.forEach(z => {
        if (!z.visible) return;
        const C = z.calc || grCompute(z);
        const nCells = C.cells.length, heavy = nCells > 700;
        pnCurLayer = 'SAN_NEN';
        // ô (đã cắt theo biên) = lưới
        C.cells.forEach(c => grGroup.add(pnLine(c.poly.map(p => [p.x, p.y]), GR_COLORS.grid, true)));
        // biên dự án
        const bl = pnLine(z.boundary.map(p => [p.x, p.y]), GR_COLORS.boundary, true);
        bl.material.dispose(); bl.material = new THREE.LineDashedMaterial({ color: GR_COLORS.boundary, dashSize: h * 1.6, gapSize: h * 0.9, depthTest: false });
        bl.computeLineDistances(); bl.userData.pnColor = GR_COLORS.boundary; bl.userData.pnLayer = 'SAN_NEN';
        grGroup.add(bl);
        if (!z.showLabels || heavy) return;
        // nhãn ô: vòng tròn + 3 dòng (diện tích / chênh cao / khối lượng), tên ô phía trên
        const rr = Math.min(z.cellX, z.cellY) * 0.34, th = Math.min(h * 0.9, rr * 0.36), nth = th * 0.72;
        const layout = grLabelLayout(z, C, rr);
        C.cells.forEach(c => {
            const net = c.fillVol - c.cutVol, area = c.area, hm = area > 1e-9 ? net / area : 0, L = layout.get(c);
            if (rr < th * 1.5) return;
            const ringCol = net < 0 ? GR_COLORS.cut : GR_COLORS.circle;   // ô ĐÀO: vòng đỏ; ô ĐẮP: vòng vàng (ô lẫn đào-đắp theo dấu khối lượng ròng)
            const px = L.x, py = L.y;
            if (L.leader) { // vòng đặt ngoài biên: chấm tại trọng tâm ô + đường dẫn tới mép vòng
                const dx = px - c.cx, dy = py - c.cy, d = Math.hypot(dx, dy) || 1;
                grGroup.add(pnLine(pnCircle(c.cx, c.cy, rr * 0.07, 12), ringCol, true));
                grGroup.add(pnLine([[c.cx, c.cy], [px - dx / d * rr, py - dy / d * rr]], ringCol));
            }
            grGroup.add(pnLine(pnCircle(px, py, rr, 32), ringCol, true));
            grGroup.add(pnLine([[px - rr * 0.95, py + rr * 0.34], [px + rr * 0.95, py + rr * 0.34]], ringCol));
            grGroup.add(pnLine([[px - rr * 0.95, py - rr * 0.34], [px + rr * 0.95, py - rr * 0.34]], ringCol));
            grGroup.add(pnLabel(c.area.toFixed(2), px, py + rr * 0.67, th, GR_COLORS.area, 0));
            grGroup.add(pnLabel(hm.toFixed(2), px, py, th, GR_COLORS.h, 0));
            grGroup.add(pnLabel(net.toFixed(2), px, py - rr * 0.67, th, GR_COLORS.vol, 0));
            grGroup.add(pnLabel(c.name, px, py + rr + th * 0.9, th, GR_COLORS.name, 0));
        });
        // nhãn nút: cao độ thiết kế (đỏ) trên, tự nhiên (tím) dưới
        if (z.showNodes) C.nodes.forEach(n => {
            const inside = C.cells.some(c => Math.abs(c.cx - n.x) <= z.cellX && Math.abs(c.cy - n.y) <= z.cellY);
            if (!inside) return;
            grGroup.add(pnLabel(n.design.toFixed(2), n.x, n.y + nth * 0.2, nth, GR_COLORS.design, 0, 0.5, 0));   // thiết kế (đỏ) ngay trên nút
            grGroup.add(pnLabel(n.exist.toFixed(2), n.x, n.y - nth * 0.2, nth, GR_COLORS.exist, 0, 0.5, 1));    // tự nhiên (tím) ngay dưới nút
        });
    });
}
function grRefresh() {
    gradingZones.forEach(grCompute);
    grRebuildGraphics();
    if (typeof gr3dRebuild === 'function') gr3dRebuild();
    if (typeof grRenderManager === 'function') grRenderManager();
}
