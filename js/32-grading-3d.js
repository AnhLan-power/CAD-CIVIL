/* =========================================================================================
 * KHỐI SAN NỀN 3D (đào / đắp theo từng ô)
 *
 *  Mỗi ô (đã cắt theo biên) cho ra tối đa 2 khối kín:
 *   - khối ĐẮP: mặt trên = cao độ thiết kế, mặt dưới = mặt đất tự nhiên (nội suy song tuyến giữa 4 nút) — nơi thiết kế cao hơn tự nhiên;
 *   - khối ĐÀO: mặt trên = mặt đất tự nhiên, mặt dưới = cao độ thiết kế — nơi thiết kế thấp hơn tự nhiên.
 *  Ô lẫn đào-đắp được tách theo dấu chênh cao (chia nhỏ mỗi tam giác 4×4 rồi xét dấu tại trọng tâm).
 *  Mô hình thể tích khớp với khối lượng tính toán (cùng nội suy song tuyến). Hiển thị 3D: đắp xanh lá, đào đỏ (trong suốt);
 *  cao độ hiển thị dùng cùng phép biến đổi với Surface/Corridor (mặt tự nhiên trùng Surface hiển thị).
 *  Dùng chung cho hiển thị và xuất IFC (js/29-ifc-export.js).
 * ========================================================================================= */

let gr3dOn = false, gr3dGroup = null;
const GR3D_COLOR = { fill: 0x2ecc71, cut: 0xe53935 };

/** Danh sách khối: { cell, kind:'fill'|'cut', pos:Float32Array(x,y,z thật), exz:Float32Array (cao độ tự nhiên tại đỉnh), index:Uint32Array, area, h, vol }. */
function grSolids(z, N) {
    const C = z.calc || grCompute(z), F = C.F, ax = z.cellX, ay = z.cellY, out = [];
    N = N || (C.cells.length > 1200 ? 2 : 4);
    const toL = p => grToLocal(F, p);
    C.cells.forEach(cell => {
        const n00 = C.nodes.get(cell.i + ',' + cell.j), n10 = C.nodes.get((cell.i + 1) + ',' + cell.j), n01 = C.nodes.get(cell.i + ',' + (cell.j + 1)), n11 = C.nodes.get((cell.i + 1) + ',' + (cell.j + 1));
        const u0 = cell.i * ax, v0 = cell.j * ay;
        const bil = (a, b, c, d) => (u, v) => { const s = (u - u0) / ax, t = (v - v0) / ay; return a * (1 - s) * (1 - t) + b * s * (1 - t) + c * (1 - s) * t + d * s * t; };
        const zE = bil(n00.exist, n10.exist, n01.exist, n11.exist), zD = bil(n00.design, n10.design, n01.design, n11.design);
        const clip = cell.poly.map(toL), regions = { fill: [], cut: [] };
        grTriangulate(clip).forEach(([a, b, c]) => {
            const P0 = clip[a], P1 = clip[b], P2 = clip[c];
            const pt = (i, j) => [P0[0] + (i / N) * (P1[0] - P0[0]) + (j / N) * (P2[0] - P0[0]), P0[1] + (i / N) * (P1[1] - P0[1]) + (j / N) * (P2[1] - P0[1])];
            const addTri = (p, q, r) => {
                const area = ((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])) / 2;
                if (Math.abs(area) < 1e-9) return;
                if (area < 0) { const t = q; q = r; r = t; }          // luôn ngược chiều kim đồng hồ (nhìn từ trên)
                const cu = (p[0] + q[0] + r[0]) / 3, cv = (p[1] + q[1] + r[1]) / 3;
                (zD(cu, cv) - zE(cu, cv) >= 0 ? regions.fill : regions.cut).push([p, q, r]);
            };
            for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) {
                addTri(pt(i, j), pt(i + 1, j), pt(i, j + 1));
                if (i + j < N - 1) addTri(pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1));
            }
        });
        ['fill', 'cut'].forEach(kind => {
            const tris = regions[kind]; if (!tris.length) return;
            // đỉnh dùng chung của cả vùng; sau đó tách thành các MẢNH liền cạnh (mảnh chỉ chạm nhau tại 1 đỉnh là khối riêng -> mỗi khối là lưới kín chuẩn)
            const ids = new Map(), W = [], tid = [];
            const vid = p => { const k = Math.round(p[0] * 1e5) + ',' + Math.round(p[1] * 1e5); let id = ids.get(k); if (id === undefined) { id = W.length; ids.set(k, id); W.push(p); } return id; };
            tris.forEach(([p, q, r]) => tid.push([vid(p), vid(q), vid(r)]));
            const parent = tid.map((_, i) => i), find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
            const edgeOwner = new Map();
            tid.forEach((t, i) => [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]].forEach(([u, v]) => { const k = Math.min(u, v) + '_' + Math.max(u, v); if (edgeOwner.has(k)) parent[find(i)] = find(edgeOwner.get(k)); else edgeOwner.set(k, i); }));
            const comps = new Map(); tid.forEach((t, i) => { const r = find(i); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(t); });
            const parts = [];
            comps.forEach(list => {
                const map = new Map(), P = [], EX = [], faces = [], edgeCount = new Map(), directed = []; let topArea = 0;
                const lid = g => { let id = map.get(g); if (id === undefined) { id = P.length / 2; map.set(g, id); const p = W[g], w = grToWorld(F, p[0], p[1]), e = zE(p[0], p[1]), d = zD(p[0], p[1]), top = kind === 'fill' ? d : e, bot = kind === 'fill' ? e : d; P.push([w.x, w.y, Math.max(top, bot)], [w.x, w.y, Math.min(top, bot)]); EX.push(e, e); } return id; };
                list.forEach(([g0, g1, g2]) => {
                    const a = lid(g0), b = lid(g1), c = lid(g2), p = W[g0], q = W[g1], r = W[g2];
                    topArea += Math.abs(((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])) / 2);
                    faces.push(2 * a, 2 * b, 2 * c, 2 * a + 1, 2 * c + 1, 2 * b + 1);                       // mặt trên và mặt dưới
                    [[a, b], [b, c], [c, a]].forEach(([u, v]) => { const k = Math.min(u, v) + '_' + Math.max(u, v); edgeCount.set(k, (edgeCount.get(k) || 0) + 1); directed.push([u, v, k]); });
                });
                directed.forEach(([a, b, k]) => { if (edgeCount.get(k) === 1) faces.push(2 * a, 2 * a + 1, 2 * b + 1, 2 * a, 2 * b + 1, 2 * b); }); // thành bên ở biên
                const pos = new Float32Array(P.length * 3); P.forEach((q, i) => { pos[3 * i] = q[0]; pos[3 * i + 1] = q[1]; pos[3 * i + 2] = q[2]; });
                let mv = 0; for (let i = 0; i < faces.length; i += 3) { const x = faces[i] * 3, y = faces[i + 1] * 3, z3 = faces[i + 2] * 3; mv += (pos[x] * (pos[y + 1] * pos[z3 + 2] - pos[y + 2] * pos[z3 + 1]) - pos[x + 1] * (pos[y] * pos[z3 + 2] - pos[y + 2] * pos[z3]) + pos[x + 2] * (pos[y] * pos[z3 + 1] - pos[y + 1] * pos[z3])) / 6; }
                parts.push({ pos, exz: Float32Array.from(EX), index: Uint32Array.from(faces), topArea, meshVol: Math.abs(mv) });
            });
            // chia diện tích / khối lượng tính toán của ô cho các mảnh theo tỉ lệ diện tích và thể tích lưới
            const cA = kind === 'fill' ? cell.fillArea : cell.cutArea, cV = kind === 'fill' ? cell.fillVol : cell.cutVol;
            const sA = parts.reduce((t, q) => t + q.topArea, 0) || 1, sV = parts.reduce((t, q) => t + q.meshVol, 0) || 1;
            parts.forEach((q, i) => {
                const area = parts.length === 1 ? cA : cA * q.topArea / sA, vol = parts.length === 1 ? cV : cV * q.meshVol / sV;
                out.push({ cell, kind, part: parts.length > 1 ? i + 1 : 0, pos: q.pos, exz: q.exz, index: q.index, area, h: area > 1e-9 ? vol / area : 0, vol });
            });
        });
    });
    return out;
}

function gr3dRebuild() {
    if (gr3dGroup) {
        scene.remove(gr3dGroup);
        gr3dGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        gr3dGroup = null;
    }
    if (!gr3dOn) return;
    gr3dGroup = new THREE.Group(); gr3dGroup.name = 'grading-3d';
    gradingZones.forEach(z => {
        if (!z.visible) return;
        const sol = grSolids(z);
        ['fill', 'cut'].forEach(kind => {
            const list = sol.filter(s => s.kind === kind); if (!list.length) return;
            let nv = 0, ni = 0; list.forEach(s => { nv += s.pos.length / 3; ni += s.index.length; });
            const pos = new Float32Array(nv * 3), idx = new Uint32Array(ni); let vo = 0, io = 0;
            list.forEach(s => {
                const n = s.pos.length / 3;
                for (let i = 0; i < n; i++) { pos[3 * (vo + i)] = s.pos[3 * i]; pos[3 * (vo + i) + 1] = s.pos[3 * i + 1]; pos[3 * (vo + i) + 2] = elevationToDisplayZ(s.exz[i]) + (s.pos[3 * i + 2] - s.exz[i]); }
                for (let i = 0; i < s.index.length; i++) idx[io + i] = s.index[i] + vo;
                vo += n; io += s.index.length;
            });
            const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
            const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: GR3D_COLOR[kind], transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
            mesh.renderOrder = 40; mesh.userData.gr3d = { zone: z.id, kind };
            const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: kind === 'fill' ? 0x0b5d33 : 0x7f1010 }));
            edges.renderOrder = 41; mesh.add(edges);
            gr3dGroup.add(mesh);
        });
    });
    scene.add(gr3dGroup);
}
function gr3dToggle(on) {
    gr3dOn = on === undefined ? !gr3dOn : !!on;
    gr3dRebuild();
    const b = document.getElementById('tool-gr3d'); if (b) b.classList.toggle('active', gr3dOn);
    if (typeof grRenderManager === 'function') grRenderManager();
    setCommandText(gr3dOn ? 'Command: Đã bật khối san nền 3D (đắp xanh lá, đào đỏ). Xoay 3D: Shift + chuột giữa.' : 'Command: Đã tắt khối san nền 3D.');
}
