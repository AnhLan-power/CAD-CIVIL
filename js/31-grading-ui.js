/* =========================================================================================
 * SAN NỀN — GIAO DIỆN, BẢNG KHỐI LƯỢNG, MẶT CẮT (xem js/30-grading.js cho phần tính toán)
 *
 *  - Công cụ "Vẽ biên khu san nền" (click các đỉnh, Enter/chuột phải/double-click để đóng), hoặc dùng polyline kín đang chọn.
 *  - Hộp thiết lập khu: cạnh ô, góc xoay lưới, Surface tự nhiên, cao độ thiết kế (phẳng / nghiêng / Surface thiết kế), K, bóc hữu cơ.
 *  - Bảng quản lý: tham số, tổng hợp, theo ô, theo cột, nút lưới (sửa tay cao độ tự nhiên / thiết kế).
 *  - Bảng khối lượng (giống bản vẽ mẫu): "Khối lượng san nền Khu X" (theo ô), "Bảng khối lượng tổng hợp" (theo cột), "Khối lượng bóc hữu cơ"
 *    — đặt lên bản vẽ thành đối tượng CAD (lưới vàng, tiêu đề đỏ) hoặc xuất CSV (mở bằng Excel).
 *  - Mặt cắt san nền: đường mặt cắt bất kỳ, cao độ tự nhiên / thiết kế, dốc, cự li lẻ, cự li cộng dồn, tên cọc (MC1.1, MC1.2...).
 * ========================================================================================= */

let grDraw = null, grPreview = null, grSectionState = null;
(function grHints() {
    Object.assign(TOOL_HINTS, {
        'gr-boundary': 'Click các đỉnh BIÊN khu san nền (Enter / chuột phải / double-click: đóng biên, Backspace: bỏ đỉnh cuối, Esc: huỷ):',
        'gr-section': 'Click các điểm của ĐƯỜNG MẶT CẮT san nền (Enter / chuột phải / double-click: kết thúc, Backspace: bỏ điểm cuối):',
        'gr-place': 'Click điểm đặt GÓC TRÊN-TRÁI của bảng trên bản vẽ (Esc: huỷ):'
    });
})();

// ------------------------------------------------------------------------------------------
// 1) Vẽ biên / đường mặt cắt
// ------------------------------------------------------------------------------------------
function grClearPreview() { if (grPreview) { scene.remove(grPreview); grPreview.geometry.dispose(); grPreview = null; } }
function grUpdatePreview(extra) {
    grClearPreview();
    if (!grDraw || !grDraw.pts.length) return;
    const pts = grDraw.pts.slice(); if (extra) pts.push(extra);
    if (grDraw.tool === 'gr-boundary' && pts.length >= 3) pts.push(pts[0]);
    const g = new THREE.BufferGeometry().setFromPoints(pts.map(p => new THREE.Vector3(p.x, p.y, 0.06)));
    grPreview = new THREE.Line(g, new THREE.LineDashedMaterial({ color: 0xffff00, dashSize: pnTextH(), gapSize: pnTextH() * 0.6, depthTest: false }));
    grPreview.computeLineDistances(); grPreview.renderOrder = 45; scene.add(grPreview);
}
function grFinishDraw() {
    const d = grDraw; grDraw = null; grClearPreview();
    setTool('select');
    if (!d) return;
    if (d.tool === 'gr-boundary') {
        if (d.pts.length < 3) { setCommandText('Command: Biên cần ít nhất 3 đỉnh — đã huỷ.'); return; }
        grOpenSetup(d.pts);
    } else if (d.tool === 'gr-section') {
        if (d.pts.length < 2) { setCommandText('Command: Mặt cắt cần ít nhất 2 điểm — đã huỷ.'); return; }
        grOpenSection(d.pts);
    }
}
renderer.domElement.addEventListener('click', ev => {
    if (!activeTool || activeTool.indexOf('gr-') !== 0) return;
    ev.stopImmediatePropagation(); ev.preventDefault();
    const p = getWorldPoint(ev); if (!p) return;
    if (activeTool === 'gr-place') { if (grPlacePending) { const f = grPlacePending; grPlacePending = null; f(p.x, p.y); } setTool('select'); return; }
    if (!grDraw) grDraw = { tool: activeTool, pts: [] };
    const last = grDraw.pts[grDraw.pts.length - 1];
    if (last && Math.hypot(last.x - p.x, last.y - p.y) < pnPxWorld() * 2) return;
    grDraw.pts.push({ x: p.x, y: p.y }); grUpdatePreview();
    setCommandText(`Command: Đã có ${grDraw.pts.length} điểm. Click điểm kế tiếp (Enter: kết thúc).`);
}, true);
renderer.domElement.addEventListener('dblclick', ev => { if (activeTool === 'gr-boundary' || activeTool === 'gr-section') { ev.stopImmediatePropagation(); grFinishDraw(); } }, true);
renderer.domElement.addEventListener('contextmenu', ev => { if (activeTool && activeTool.indexOf('gr-') === 0) { ev.preventDefault(); ev.stopImmediatePropagation(); if (grDraw) grFinishDraw(); else setTool('select'); } }, true);
renderer.domElement.addEventListener('pointermove', ev => { if (grDraw && (activeTool === 'gr-boundary' || activeTool === 'gr-section')) { const p = getWorldPoint(ev); if (p) grUpdatePreview({ x: p.x, y: p.y }); } });
window.addEventListener('keydown', ev => {
    if (!activeTool || activeTool.indexOf('gr-') !== 0) return;
    const t = ev.target && ev.target.tagName; if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
    if (ev.key === 'Enter') { ev.preventDefault(); ev.stopImmediatePropagation(); if (grDraw) grFinishDraw(); else setTool('select'); }
    else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); grDraw = null; grClearPreview(); grPlacePending = null; setTool('select'); }
    else if (ev.key === 'Backspace' && grDraw) { ev.preventDefault(); ev.stopImmediatePropagation(); grDraw.pts.pop(); grUpdatePreview(); }
}, true);
(function wrapSetToolForGrading() {
    const orig = setTool;
    setTool = function (tool) {
        if (grDraw && tool !== grDraw.tool) { grDraw = null; grClearPreview(); }
        orig(tool);
    };
})();
let grPlacePending = null;

function grFromSelection() {
    for (const id of selectedIds) {
        const e = entities.get(id); if (!e || !e.object.isLine) continue;
        const pa = e.object.geometry.attributes.position, v = new THREE.Vector3(), pts = [];
        e.object.updateMatrixWorld(true);
        for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(e.object.matrixWorld); pts.push({ x: v.x, y: v.y }); }
        const closed = e.object.isLineLoop || (pts.length > 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 1e-6);
        if (closed && pts.length >= 3) { if (e.object.isLine && !e.object.isLineLoop && pts.length > 3) pts.pop(); grOpenSetup(pts); return; }
    }
    setCommandText('Command: Hãy chọn (công cụ Select) 1 polyline/hình chữ nhật KÍN làm biên khu san nền rồi bấm lại.');
}

// ------------------------------------------------------------------------------------------
// 2) Hộp thiết lập khu
// ------------------------------------------------------------------------------------------
function grOpenSetup(boundary) {
    const old = document.getElementById('gr-setup'); if (old) old.remove();
    let cx = 0, cy = 0; boundary.forEach(p => { cx += p.x; cy += p.y; }); cx /= boundary.length; cy /= boundary.length;
    const nz = pnNaturalZ({ natSurface: '' }, cx, cy), z0 = (nz === null || nz === undefined) ? 0 : +(nz + 0.5).toFixed(2);
    const el = document.createElement('div'); el.id = 'gr-setup'; el.className = 'pn-setup'; el.style.width = '470px';
    el.innerHTML = `<div class="pn-setup-title">🧱 Khu san nền (lưới ô vuông)</div>
        <div class="pn-setup-grid">
            <label>Tên khu</label><input id="gr-s-name" type="text" value="Khu ${gradingZones.length + 1}">
            <label>Cạnh ô: X × Y (m)</label><span><input id="gr-s-ax" type="number" step="1" value="10" style="width:70px"> × <input id="gr-s-ay" type="number" step="1" value="10" style="width:70px"></span>
            <label>Góc xoay lưới (độ)</label><input id="gr-s-th" type="number" step="1" value="0">
            <label>Surface tự nhiên</label><select id="gr-s-nat">${pnSurfaceOptions('natural', '')}</select>
            <label>Cao độ thiết kế</label><select id="gr-s-mode"><option value="flat">Mặt phẳng nằm ngang</option><option value="plane">Mặt nghiêng (độ dốc theo X, Y)</option><option value="surface">Theo Surface thiết kế</option></select>
            <label>Cao độ (phẳng / tại tâm khu) (m)</label><input id="gr-s-z" type="number" step="0.01" value="${z0}">
            <label>Dốc theo X, Y (%)</label><span><input id="gr-s-sx" type="number" step="0.01" value="0" style="width:70px"> , <input id="gr-s-sy" type="number" step="0.01" value="0" style="width:70px"></span>
            <label>Surface thiết kế</label><select id="gr-s-fin">${pnSurfaceOptions('design', '')}</select>
            <label>Hệ số đầm nén K</label><input id="gr-s-k" type="number" step="0.01" value="1">
            <label>Bóc hữu cơ: dày (m), tính trên</label><span><input id="gr-s-ot" type="number" step="0.05" value="0.2" style="width:70px"> <select id="gr-s-ob"><option value="all">toàn bộ diện tích</option><option value="fill">diện tích đắp</option></select></span>
            <label>Ký hiệu ô: hàng bắt đầu, cột bắt đầu</label><span><input id="gr-s-rs" type="text" value="A" style="width:50px"> , <input id="gr-s-cs" type="number" step="1" value="1" style="width:60px"></span>
        </div>
        <div class="pn-setup-note">Tên ô = chữ cái hàng (từ Nam lên Bắc) + số cột (từ Tây sang Đông), VD "E8". Ô được cắt theo biên dự án; khối lượng = ∫(thiết kế − tự nhiên) trên phần ô nằm trong biên. Cao độ tự nhiên lấy từ Surface tự nhiên (nút ngoài Surface được nội suy).</div>
        <div class="pn-setup-btns"><button id="gr-s-ok">▶ Tạo khu & tính</button><button id="gr-s-cancel">Huỷ</button></div>`;
    document.body.appendChild(el);
    const g = id => document.getElementById(id), num = id => { const v = parseFloat((g(id).value || '').replace(',', '.')); return isNaN(v) ? 0 : v; };
    g('gr-s-cancel').onclick = () => el.remove();
    el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') el.remove(); });
    g('gr-s-ok').onclick = () => {
        const mode = g('gr-s-mode').value;
        const z = grNewZone(boundary, {
            name: g('gr-s-name').value || undefined, cellX: Math.max(0.5, num('gr-s-ax')), cellY: Math.max(0.5, num('gr-s-ay')), theta: num('gr-s-th'),
            natSurface: g('gr-s-nat').value, designMode: mode, designZ: num('gr-s-z'), planeZ0: num('gr-s-z'), slopeX: num('gr-s-sx'), slopeY: num('gr-s-sy'),
            finSurface: g('gr-s-fin').value, K: num('gr-s-k') || 1, organic: { t: num('gr-s-ot'), basis: g('gr-s-ob').value }, rowStart: (g('gr-s-rs').value || 'A').toUpperCase().slice(0, 1), colStart: Math.round(num('gr-s-cs')) || 1
        });
        grMgr = z; el.remove(); grRefresh(); grOpenManager(z);
        const C = z.calc;
        setCommandText(`Command: Đã tạo "${z.name}": ${C.cells.length} ô, diện tích ${C.total.area.toFixed(2)} m², đắp ${C.total.fillVol.toFixed(2)} m³, đào ${C.total.cutVol.toFixed(2)} m³.`);
    };
}

// ------------------------------------------------------------------------------------------
// 3) Bảng quản lý
// ------------------------------------------------------------------------------------------
const grF2 = v => (v === null || v === undefined || isNaN(v)) ? '' : pnRound2(v).toFixed(2);
const grNz = v => Math.abs(v) > 0.005 ? pnRound2(v).toFixed(2) : '';
function grEnsureManager() {
    let el = document.getElementById('gr-panel'); if (el) return el;
    el = document.createElement('div'); el.id = 'gr-panel';
    el.innerHTML = `<div class="panel-header"><span>🧱 San nền — lưới ô vuông</span><button class="close-btn" id="gr-close" title="Đóng">✕</button></div><div class="panel-body" id="gr-body"></div>`;
    document.body.appendChild(el);
    document.getElementById('gr-close').onclick = () => { el.style.display = 'none'; };
    el.addEventListener('keydown', e => e.stopPropagation());
    if (window.cadMakeFloating) window.cadMakeFloating(el);
    el.addEventListener('change', grOnManagerChange); el.addEventListener('click', grOnManagerClick);
    return el;
}
function grOpenManager(z) {
    const el = grEnsureManager(); el.style.display = 'flex';
    if (window.cadBringToFront) cadBringToFront(el);
    if (z) grMgr = z;
    grRenderManager();
}
const grIn = (f, v, w, extra) => `<input class="pn-in" data-f="${f}" value="${v === null || v === undefined ? '' : v}" style="width:${w || 56}px" ${extra || ''}>`;
function grRenderManager() {
    const el = document.getElementById('gr-panel'), body = document.getElementById('gr-body');
    if (!el || !body || el.style.display === 'none') return;
    if (!gradingZones.length) { body.innerHTML = '<div class="pn-empty">Chưa có khu san nền. Dùng tab <b>San nền</b> → "Vẽ biên khu" (hoặc chọn polyline kín rồi bấm "Từ polyline đang chọn").</div>'; return; }
    if (!grMgr || !gradingZones.includes(grMgr)) grMgr = gradingZones[0];
    const z = grMgr, C = z.calc || grCompute(z), T = C.total, esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let h = `<div class="pn-bar">
        <label>Khu <select id="gr-sel" class="pn-in">${gradingZones.map(q => `<option value="${q.id}"${q === z ? ' selected' : ''}>${esc(q.name)}</option>`).join('')}</select></label>
        <button data-act="recalc">↻ Tính lại</button><button data-act="tables" title="Đặt các bảng khối lượng lên bản vẽ">📋 Bảng lên bản vẽ</button>
        <button data-act="section" title="Vẽ mặt cắt san nền">📈 Mặt cắt</button><button data-act="csv" title="Xuất CSV (mở bằng Excel)">⬇ CSV</button>
        <button data-act="ifc" title="Xuất IFC (khối đào/đắp từng ô kèm thông tin)">🏗 IFC</button>
        <label title="Khối đào / đắp 3D theo từng ô"><input type="checkbox" data-act="gr3d" ${gr3dOn ? 'checked' : ''}> Khối 3D</label>
        <button data-act="delzone">🗑 Xoá khu</button>
        <label style="margin-left:auto"><input type="checkbox" data-f="z.visible" ${z.visible ? 'checked' : ''}> Hiện trên bản vẽ</label>
        <label><input type="checkbox" data-f="z.showLabels" ${z.showLabels ? 'checked' : ''}> Nhãn ô</label><label title="Ô nhỏ ven biên: đưa vòng ra ngoài biên để không đè lên vòng khác"><input type="checkbox" data-f="z.labelAuto" ${z.labelAuto !== false ? 'checked' : ''}> Tránh chồng</label><label><input type="checkbox" data-f="z.showNodes" ${z.showNodes ? 'checked' : ''}> Nhãn nút</label>
    </div>
    <div class="pn-warn" style="background:transparent;color:#aaa">Vòng <b style="color:#ffff00">vàng</b> = ô đắp · vòng <b style="color:#ff4444">đỏ</b> = ô đào (theo dấu khối lượng ròng) · trong vòng: diện tích (xanh lá) / chênh cao TB (trắng) / khối lượng (xanh lơ)</div>
    <div class="pn-params"><label>Tên ${grIn('z.name', esc(z.name), 110)}</label><label>Cạnh ô ${grIn('z.cellX', z.cellX, 40)} × ${grIn('z.cellY', z.cellY, 40)} m</label><label>Góc lưới ${grIn('z.theta', z.theta, 40)}°</label>
        <label>Dịch gốc U,V ${grIn('z.shiftU', z.shiftU, 40)} , ${grIn('z.shiftV', z.shiftV, 40)} m</label><label>Hàng đầu ${grIn('z.rowStart', z.rowStart, 28)} Cột đầu ${grIn('z.colStart', z.colStart, 32)}</label>
        <label>K ${grIn('z.K', z.K, 40)}</label><label>Hữu cơ dày ${grIn('z.organic.t', z.organic.t, 40)} m trên <select class="pn-in" data-f="z.organic.basis"><option value="all"${z.organic.basis === 'all' ? ' selected' : ''}>toàn bộ</option><option value="fill"${z.organic.basis === 'fill' ? ' selected' : ''}>diện tích đắp</option></select></label></div>
    <div class="pn-params"><label>Surface tự nhiên <select class="pn-in" data-f="z.natSurface">${pnSurfaceOptions('natural', z.natSurface)}</select></label>
        <label>Thiết kế <select class="pn-in" data-f="z.designMode"><option value="flat"${z.designMode === 'flat' ? ' selected' : ''}>Phẳng</option><option value="plane"${z.designMode === 'plane' ? ' selected' : ''}>Nghiêng</option><option value="surface"${z.designMode === 'surface' ? ' selected' : ''}>Surface thiết kế</option></select></label>
        <label>Cao độ phẳng ${grIn('z.designZ', z.designZ, 52)}</label><label>Nghiêng: z tâm ${grIn('z.planeZ0', z.planeZ0, 52)} dốc X ${grIn('z.slopeX', z.slopeX, 40)}% Y ${grIn('z.slopeY', z.slopeY, 40)}%</label>
        <label>Surface thiết kế <select class="pn-in" data-f="z.finSurface">${pnSurfaceOptions('design', z.finSurface)}</select></label><label>Nền mặc định ${grIn('z.baseGround', z.baseGround, 48)}</label></div>`;
    if (C.warn.length) h += `<div class="pn-warn">⚠ ${C.warn.map(esc).join(' · ')}</div>`;
    h += `<div class="pn-sec">Tổng hợp — ${esc(z.name)}</div><div class="pn-wrap"><table class="pn-table">
        <tr><th>Số ô</th><th>Diện tích (m²)</th><th>DT đào</th><th>DT đắp</th><th>KL đào (m³)</th><th>KL đắp (m³)</th><th>KL đắp × K</th><th>Bóc hữu cơ (m³)</th></tr>
        <tr><td>${C.cells.length}</td><td class="ro">${grF2(T.area)}</td><td class="ro">${grF2(T.cutArea)}</td><td class="ro">${grF2(T.fillArea)}</td><td class="ro">${grF2(T.cutVol)}</td><td class="ro">${grF2(T.fillVol)}</td><td class="ro">${grF2(C.fillVolK)}</td><td class="ro">${grF2(C.organic.vol)}</td></tr></table></div>`;
    h += `<div class="pn-sec">Theo cột</div><div class="pn-wrap"><table class="pn-table"><tr><th>Cột</th><th>DT đào</th><th>DT đắp</th><th>KL đào</th><th>KL đắp</th></tr>`;
    Array.from(C.columns.values()).sort((a, b) => a.col - b.col).forEach(c => { h += `<tr><td>Cột ${c.col}</td><td class="ro">${grF2(c.cutArea)}</td><td class="ro">${grF2(c.fillArea)}</td><td class="ro">${grF2(c.cutVol)}</td><td class="ro">${grF2(c.fillVol)}</td></tr>`; });
    h += `</table></div><div class="pn-sec">Theo ô (${C.cells.length})</div><div class="pn-wrap" style="max-height:230px"><table class="pn-table"><tr><th>Stt</th><th>Tên</th><th>DT đào</th><th>DT đắp</th><th>h đào</th><th>h đắp</th><th>KL đào</th><th>KL đắp</th><th>Ô</th></tr>`;
    C.cells.slice(0, 600).forEach((c, i) => { h += `<tr data-cell="${i}"><td>${i + 1}</td><td>${esc(c.name)}</td><td class="ro">${grNz(c.cutArea)}</td><td class="ro">${grNz(c.fillArea)}</td><td class="ro">${grNz(c.cutH)}</td><td class="ro">${grNz(c.fillH)}</td><td class="ro">${grNz(c.cutVol)}</td><td class="ro">${grNz(c.fillVol)}</td><td>${c.full ? 'đủ' : 'cắt biên'}${c.mixed ? ' · đào+đắp' : ''}</td></tr>`; });
    h += `</table></div><details><summary class="pn-sec" style="cursor:pointer">Nút lưới — sửa tay cao độ (để trống = tự tính)</summary><div class="pn-wrap" style="max-height:230px"><table class="pn-table"><tr><th>Nút</th><th>X</th><th>Y</th><th>Tự nhiên</th><th>Thiết kế</th><th>Chênh</th></tr>`;
    let cnt = 0;
    C.nodes.forEach((n, key) => {
        if (cnt > 500) return;
        if (!C.cells.some(c => c.i <= n.i && c.i + 1 >= n.i && c.j <= n.j && c.j + 1 >= n.j)) return;
        cnt++;
        const ov = z.overrides[key] || {};
        h += `<tr><td>${key}</td><td class="ro">${n.x.toFixed(2)}</td><td class="ro">${n.y.toFixed(2)}</td><td>${grIn('n.exist:' + key, ov.exist === undefined ? '' : ov.exist, 60, `placeholder="${grF2(n.exist)}"`)}</td><td>${grIn('n.design:' + key, ov.design === undefined ? '' : ov.design, 60, `placeholder="${grF2(n.design)}"`)}</td><td class="ro">${grF2(n.d)}</td></tr>`;
    });
    h += '</table></div></details>';
    body.innerHTML = h;
}
function grOnManagerChange(e) {
    const el = e.target;
    if (el.id === 'gr-sel') { grMgr = gradingZones.find(q => String(q.id) === el.value); grRenderManager(); return; }
    const f = el.dataset.f; if (!f) return;
    const z = grMgr, v = el.type === 'checkbox' ? el.checked : el.value.trim(), num = (typeof v === 'string' && v !== '') ? parseFloat(v.replace(',', '.')) : null;
    if (f.indexOf('n.') === 0) { // chỉnh tay nút
        const [, kind, key] = f.split(/[.:]/); const ov = z.overrides[key] || (z.overrides[key] = {});
        if (v === '' || num === null || isNaN(num)) delete ov[kind]; else ov[kind] = num;
        if (!Object.keys(ov).length) delete z.overrides[key];
    } else if (f === 'z.visible' || f === 'z.showLabels' || f === 'z.showNodes' || f === 'z.labelAuto') z[f.slice(2)] = v;
    else if (f === 'z.name') z.name = v || z.name;
    else if (f === 'z.rowStart') z.rowStart = (v || 'A').toUpperCase().slice(0, 1);
    else if (f === 'z.designMode' || f === 'z.natSurface' || f === 'z.finSurface') z[f.slice(2)] = v;
    else if (f === 'z.organic.basis') z.organic.basis = v;
    else if (f === 'z.organic.t') { if (num !== null && !isNaN(num)) z.organic.t = num; }
    else if (num !== null && !isNaN(num)) {
        const k = f.slice(2);
        if (['cellX', 'cellY'].includes(k) && num < 0.5) return;
        z[k] = k === 'colStart' ? Math.round(num) : num;
    }
    grRefresh();
}
function grOnManagerClick(e) {
    const act = e.target.dataset && e.target.dataset.act, z = grMgr;
    if (act === 'recalc') { z.overrides = {}; grRefresh(); }
    else if (act === 'delzone') { grDeleteZone(z); grRefresh(); }
    else if (act === 'csv') grExportCsv(z);
    else if (act === 'tables') grOpenTablesDialog(z);
    else if (act === 'section') { setTool('gr-section'); }
    else if (act === 'ifc') ifcOpenDialog();
    else if (act === 'gr3d') gr3dToggle(e.target.checked);
    else { const tr = e.target.closest && e.target.closest('tr[data-cell]'); if (tr) { const c = z.calc.cells[+tr.dataset.cell]; if (c) pnZoomTo(c.cx, c.cy); } }
}

// ------------------------------------------------------------------------------------------
// 4) Bảng khối lượng (đối tượng vẽ: toạ độ pixel — 1 mm giấy = PN_DRAW_ZOOM px)
// ------------------------------------------------------------------------------------------
const GR_TBL = { grid: '#ffff00', head: '#ff2020', text: '#ffffff' };
class GrTableBuilder {
    constructor(x0, y0) { this.prims = []; this.x0 = x0; this.y0 = y0; this.mm = PN_DRAW_ZOOM; }
    cell(x, y, w, h, txt, o) { // toạ độ theo mm; o: {c, a:'middle|end|start', bold}
        o = o || {}; const m = this.mm;
        this.prims.push({ t: 'rect', x: this.x0 + x * m, y: this.y0 + y * m, w: w * m, h: h * m, c: GR_TBL.grid, sw: 1 });
        if (txt !== '' && txt !== undefined && txt !== null) {
            const a = o.a || 'middle', tx = a === 'end' ? x + w - 1.5 : (a === 'start' ? x + 1.5 : x + w / 2);
            this.prims.push({ t: 'text', x: this.x0 + tx * m, y: this.y0 + (y + h / 2) * m, txt: String(txt), size: o.size || 12, c: o.c || GR_TBL.text, anchor: a });
        }
    }
    get width() { return this.w * this.mm; }
}
function grTableCells(z) {
    const C = z.calc, B = new GrTableBuilder(0, 0), RH = 6.5, W = [12, 22, 24, 24, 20, 20, 26, 26], tot = W.reduce((a, b) => a + b, 0);
    let y = 0;
    B.cell(0, y, tot, RH + 0.5, 'Khối lượng san nền ' + z.name, { c: GR_TBL.head }); y += RH + 0.5;
    const X = []; W.reduce((a, w, i) => (X[i] = a, a + w), 0);
    B.cell(X[0], y, W[0], RH * 2, 'Stt', { c: GR_TBL.head }); B.cell(X[1], y, W[1], RH * 2, 'Tên', { c: GR_TBL.head });
    B.cell(X[2], y, W[2] + W[3], RH, 'Diện tích (m2)', { c: GR_TBL.head }); B.cell(X[4], y, W[4] + W[5], RH, 'Chênh cao (m)', { c: GR_TBL.head }); B.cell(X[6], y, W[6] + W[7], RH, 'Khối lượng (m3)', { c: GR_TBL.head });
    y += RH; ['Đào', 'Đắp'].forEach((t, k) => [2, 4, 6].forEach(c => B.cell(X[c + k], y, W[c + k], RH, t, { c: GR_TBL.head }))); y += RH;
    C.cells.forEach((c, i) => {
        B.cell(X[0], y, W[0], RH, i + 1); B.cell(X[1], y, W[1], RH, c.name);
        [[2, c.cutArea], [3, c.fillArea], [4, c.cutH], [5, c.fillH], [6, c.cutVol], [7, c.fillVol]].forEach(([k, v]) => B.cell(X[k], y, W[k], RH, grNz(v), { a: 'end' }));
        y += RH;
    });
    B.cell(X[0], y, W[0] + W[1], RH, ''); [[2, C.total.cutArea], [3, C.total.fillArea]].forEach(([k, v]) => B.cell(X[k], y, W[k], RH, grNz(v), { a: 'end' }));
    B.cell(X[4], y, W[4] + W[5], RH, ''); [[6, C.total.cutVol], [7, C.total.fillVol]].forEach(([k, v]) => B.cell(X[k], y, W[k], RH, grNz(v), { a: 'end' }));
    B.w = tot; B.h = y + RH; return B;
}
function grTableColumns(z) {
    const C = z.calc, cols = Array.from(C.columns.values()).sort((a, b) => a.col - b.col), B = new GrTableBuilder(0, 0), RH = 6.5, LW = 38, CW = 24, tot = LW + CW * (cols.length + 1);
    let y = 0;
    B.cell(0, y, tot, RH + 0.5, 'BẢNG KHỐI LƯỢNG TỔNG HỢP', { c: GR_TBL.head }); y += RH + 0.5;
    B.cell(0, y, LW, RH, ''); cols.forEach((c, i) => B.cell(LW + i * CW, y, CW, RH, 'Cột ' + c.col, { c: GR_TBL.head })); B.cell(LW + cols.length * CW, y, CW, RH, 'Tổng', { c: GR_TBL.head }); y += RH;
    [['Diện tích đào (m2)', 'cutArea'], ['Diện tích đắp (m2)', 'fillArea'], ['Khối lượng đào (m3)', 'cutVol'], ['Khối lượng đắp (m3)', 'fillVol']].forEach(([lab, k]) => {
        B.cell(0, y, LW, RH, lab, { a: 'start' });
        cols.forEach((c, i) => B.cell(LW + i * CW, y, CW, RH, pnRound2(c[k]).toFixed(2), { a: 'end' }));
        B.cell(LW + cols.length * CW, y, CW, RH, pnRound2(C.total[k]).toFixed(2), { a: 'end' }); y += RH;
    });
    B.w = tot; B.h = y; return B;
}
function grTableOrganic(z) {
    const C = z.calc, B = new GrTableBuilder(0, 0), RH = 6.5, W = [12, 28, 34, 30, 34], tot = W.reduce((a, b) => a + b, 0), X = []; W.reduce((a, w, i) => (X[i] = a, a + w), 0);
    let y = 0;
    B.cell(0, y, tot, RH + 0.5, 'Khối lượng bóc hữu cơ', { c: GR_TBL.head }); y += RH + 0.5;
    B.cell(X[0], y, W[0], RH * 2, 'Stt', { c: GR_TBL.head }); B.cell(X[1], y, W[1], RH * 2, 'Tên', { c: GR_TBL.head });
    B.cell(X[2], y, W[2], RH, 'Diện tích (m2)', { c: GR_TBL.head }); B.cell(X[3], y, W[3], RH, 'Chênh cao (m)', { c: GR_TBL.head }); B.cell(X[4], y, W[4], RH, 'Khối lượng (m3)', { c: GR_TBL.head }); y += RH;
    [2, 3, 4].forEach(k => B.cell(X[k], y, W[k], RH, z.organic.basis === 'fill' ? 'Đắp' : 'Đào + Đắp', { c: GR_TBL.head })); y += RH;
    B.cell(X[0], y, W[0], RH, 1); B.cell(X[1], y, W[1], RH, z.name);
    B.cell(X[2], y, W[2], RH, pnRound2(C.organic.area).toFixed(2), { a: 'end' }); B.cell(X[3], y, W[3], RH, pnRound2(C.organic.t).toFixed(2), { a: 'end' }); B.cell(X[4], y, W[4], RH, pnRound2(C.organic.vol).toFixed(2), { a: 'end' }); y += RH;
    B.w = tot; B.h = y; return B;
}
/** Ghép các bảng (xếp dọc, cách 10 mm) thành 1 danh sách đối tượng vẽ. */
function grTablesPrims(z, which) {
    const parts = []; if (which.cells) parts.push(grTableCells(z)); if (which.columns) parts.push(grTableColumns(z)); if (which.organic) parts.push(grTableOrganic(z));
    const m = PN_DRAW_ZOOM, prims = []; let y = 0, w = 0;
    parts.forEach(b => { b.prims.forEach(p => { const q = Object.assign({}, p); if (q.t === 'rect') q.y += y; else if (q.t === 'text') q.y += y; prims.push(q); }); y += b.h * m + 10 * m; w = Math.max(w, b.w * m); });
    return { prims, width: Math.ceil(w), height: Math.ceil(Math.max(0, y - 10 * m)) };
}
function grOpenTablesDialog(z) {
    const old = document.getElementById('gr-tbl-dialog'); if (old) old.remove();
    const el = document.createElement('div'); el.id = 'gr-tbl-dialog'; el.className = 'pn-setup';
    el.innerHTML = `<div class="pn-setup-title">📋 Bảng khối lượng lên bản vẽ — ${z.name}</div>
        <div style="line-height:1.9;margin:6px 0"><label><input type="checkbox" id="gt-cells" checked> Khối lượng san nền (theo ô)</label><br><label><input type="checkbox" id="gt-cols" checked> Bảng khối lượng tổng hợp (theo cột)</label><br><label><input type="checkbox" id="gt-org" checked> Khối lượng bóc hữu cơ</label></div>
        <div class="pn-setup-note">Bảng là các đối tượng CAD thật (lưới vàng, tiêu đề đỏ, chữ trắng) theo tỉ lệ bản vẽ hiện tại 1:${PN.scale}. Sau khi bấm "Đặt bảng", click điểm góc trên-trái trên bản vẽ.</div>
        <div class="pn-setup-btns"><button id="gt-ok">📋 Đặt bảng</button><button id="gt-cancel">Huỷ</button></div>`;
    document.body.appendChild(el);
    const g = id => document.getElementById(id);
    g('gt-cancel').onclick = () => el.remove();
    g('gt-ok').onclick = () => {
        const which = { cells: g('gt-cells').checked, columns: g('gt-cols').checked, organic: g('gt-org').checked }; el.remove();
        if (!which.cells && !which.columns && !which.organic) return;
        grPlacePending = (x, y) => { const r = grTablesPrims(z, which); pnPlacePrims(r, x, y, { prefix: 'SAN_NEN_BANG', what: 'bảng khối lượng san nền' }); };
        setTool('gr-place');
    };
}
function grExportCsv(z) {
    const C = z.calc, q = v => '"' + String(v).replace(/"/g, '""') + '"', rows = [];
    rows.push(['Khối lượng san nền ' + z.name]); rows.push(['Stt', 'Tên', 'DT đào (m2)', 'DT đắp (m2)', 'Chênh cao đào (m)', 'Chênh cao đắp (m)', 'KL đào (m3)', 'KL đắp (m3)']);
    C.cells.forEach((c, i) => rows.push([i + 1, c.name, c.cutArea, c.fillArea, c.cutH, c.fillH, c.cutVol, c.fillVol].map((v, k) => k > 1 ? pnRound2(v).toFixed(2) : v)));
    rows.push(['', 'Tổng', ...['cutArea', 'fillArea'].map(k => pnRound2(C.total[k]).toFixed(2)), '', '', ...['cutVol', 'fillVol'].map(k => pnRound2(C.total[k]).toFixed(2))]);
    rows.push([]); rows.push(['BẢNG KHỐI LƯỢNG TỔNG HỢP']);
    const cols = Array.from(C.columns.values()).sort((a, b) => a.col - b.col);
    rows.push(['', ...cols.map(c => 'Cột ' + c.col), 'Tổng']);
    [['Diện tích đào (m2)', 'cutArea'], ['Diện tích đắp (m2)', 'fillArea'], ['Khối lượng đào (m3)', 'cutVol'], ['Khối lượng đắp (m3)', 'fillVol']].forEach(([l, k]) => rows.push([l, ...cols.map(c => pnRound2(c[k]).toFixed(2)), pnRound2(C.total[k]).toFixed(2)]));
    rows.push([]); rows.push(['Khối lượng bóc hữu cơ']); rows.push(['Stt', 'Tên', 'Diện tích (m2)', 'Chênh cao (m)', 'Khối lượng (m3)']); rows.push([1, z.name, pnRound2(C.organic.area).toFixed(2), pnRound2(C.organic.t).toFixed(2), pnRound2(C.organic.vol).toFixed(2)]);
    rows.push([]); rows.push(['Hệ số đầm nén K', z.K, 'KL đắp x K (m3)', pnRound2(C.fillVolK).toFixed(2)]);
    const text = '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n');
    expDownload(new TextEncoder().encode(text), ('san-nen-' + z.name).replace(/[\\/:*?"<>|\s]+/g, '_') + '.csv', 'text/csv');
    setCommandText('Command: Đã xuất CSV khối lượng san nền (mở bằng Excel).');
}

// ------------------------------------------------------------------------------------------
// 5) Mặt cắt san nền
// ------------------------------------------------------------------------------------------
function grSectionData(z, pts, interval, prefix) {
    const stations = []; let st = 0, nxt = interval;
    const L = pts.map((p, i) => { if (i) st += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y); return st; });
    const total = L[L.length - 1], at = s => { // điểm tại cự li s dọc đường
        for (let i = 1; i < pts.length; i++) if (s <= L[i] + 1e-9) { const t = (s - L[i - 1]) / ((L[i] - L[i - 1]) || 1); return { x: pts[i - 1].x + t * (pts[i].x - pts[i - 1].x), y: pts[i - 1].y + t * (pts[i].y - pts[i - 1].y) }; }
        return pts[pts.length - 1];
    };
    const marks = new Set(L.map(v => +v.toFixed(4)));
    if (interval > 0) for (let s = interval; s < total - 1e-6; s += interval) if (!L.some(v => Math.abs(v - s) < interval * 0.2)) marks.add(+s.toFixed(4)); // bỏ cọc chen sát đỉnh
    Array.from(marks).sort((a, b) => a - b).forEach((s, i) => { const p = at(s); const ex = pnNaturalZ({ natSurface: z.natSurface }, p.x, p.y); stations.push({ s, x: p.x, y: p.y, exist: ex === undefined ? null : ex, design: grDesignZ(z, p.x, p.y), name: prefix + (i + 1), vertex: L.some(v => Math.abs(v - s) < 1e-3) }); });
    stations.forEach((q, i) => { if (q.exist === null) { const a = stations.slice(0, i).reverse().find(r => r.exist !== null), b = stations.slice(i + 1).find(r => r.exist !== null); q.exist = (a && b) ? (a.exist + b.exist) / 2 : (a || b ? (a || b).exist : z.baseGround || 0); q.filled = true; } });
    return { stations, total };
}
function grSectionPrims(z, sec, o) {
    const th = PNP_THEMES[o.white ? 'light' : 'dark'], S = sec.stations, N = S.length;
    const mm = o.zoom, ppmX = mm * 1000 / o.sx, ppmY = mm * 1000 / o.sy;
    const L0 = 210, x0 = L0 + 70, dataW = Math.max(520, sec.total * ppmX), W = x0 + dataW + 60;
    const xs = S.map(q => x0 + q.s * ppmX);
    const zs = []; S.forEach(q => { zs.push(q.exist, q.design); });
    const step = (Math.max(...zs) - Math.min(...zs)) > 12 ? 2 : 1;
    const aMin = Math.floor((Math.min(...zs) - 0.6) / step) * step, aMax = Math.ceil((Math.max(...zs) + 1.2) / step) * step;
    const titleH = 78, top = titleH, chartH = (aMax - aMin) * ppmY, bot = top + chartH, yOf = v => top + (aMax - v) * ppmY, prims = [];
    const T = (x, y, txt, p) => { p = p || {}; prims.push({ t: 'text', x, y, txt, size: p.size || 12, c: p.fill || th.text, anchor: p.anchor || 'middle', rot: p.rot, weight: p.weight }); };
    const Ln = (x1, y1, x2, y2, c, w) => prims.push({ t: 'line', x1, y1, x2, y2, c, w: w || 1 });
    const Pl = (pts, c, w) => prims.push({ t: 'poly', pts, c, w: w || 1 });
    const mid = x0 + dataW / 2;
    prims.push({ t: 'rect', x: mid - 170, y: 12, w: 340, h: 50, c: '#ff7a7a', sw: 1.5 });
    T(mid, 29, 'Mặt cắt san nền ' + (o.name || ''), { fill: '#ff8a8a', size: 15, weight: 'bold' }); T(mid, 49, `Tỷ lệ X: 1/${o.sx}  Y: 1/${o.sy}`, { fill: '#ff8a8a', size: 13, weight: 'bold' });
    Ln(x0 - 24, top, x0 - 24, bot, th.green, 1);
    for (let v = aMin; v <= aMax + 1e-9; v += step) { Ln(x0 - 28, yOf(v), x0 - 20, yOf(v), th.green, 1); T(x0 - 32, yOf(v), String(v), { anchor: 'end', fill: th.green, size: 12 }); }
    T(L0 - 22, top + chartH / 2, 'Cao độ (m)', { fill: th.blue, size: 14, rot: -90 });
    xs.forEach(x => Ln(x, top, x, bot, th.gray, 0.8));
    Pl(S.map((q, i) => [xs[i], yOf(q.exist)]), th.green, 1.8); Pl(S.map((q, i) => [xs[i], yOf(q.design)]), th.red, 1.8);
    xs.forEach((x, i) => { prims.push({ t: 'circle', cx: x, cy: yOf(S[i].design), r: 2.5, fill: th.red }); prims.push({ t: 'circle', cx: x, cy: yOf(S[i].exist), r: 2.5, fill: th.green }); });
    [[th.green, 'Đường tự nhiên'], [th.red, 'Đường thiết kế']].forEach((lg, i) => { const lx = W - 220, ly = 18 + i * 18; Ln(lx, ly, lx + 22, ly, lg[0], 2); T(lx + 28, ly, lg[1], { anchor: 'start', size: 11 }); });
    const rows = [['Cao độ tự nhiên (m)', 54, 'vals', S.map(q => q.exist), th.yellow], ['Cao độ thiết kế (m)', 54, 'vals', S.map(q => q.design), th.red], ['Dốc dọc thiết kế (%)', 52, 'diag'], ['Cự li lẻ (m)', 46, 'seg'], ['Cự li cộng dồn (m)', 58, 'vals', S.map(q => q.s), th.green], ['Tên cọc', 58, 'names'], ['Đường thẳng, đường cong', 40, 'line'], ['Bình đồ sơ lược', 40, 'line2']];
    let y = bot + 8; const tTop = y, xL = 30, xEnd = x0 + dataW + 40;
    rows.forEach(r => {
        const y1 = y, y2 = y + r[1], yc = (y1 + y2) / 2; Ln(xL, y1, xEnd, y1, th.grid, 1.3); T(xL + 8, yc, r[0], { anchor: 'start', size: 12, fill: th.green });
        if (r[2] === 'vals') xs.forEach((x, i) => T(x, yc, pnRound2(r[3][i]).toFixed(2), { rot: -90, fill: r[4], size: 12, weight: 'bold' }));
        else if (r[2] === 'diag') for (let i = 0; i + 1 < N; i++) { const len = S[i + 1].s - S[i].s, sl = len > 0 ? (S[i + 1].design - S[i].design) / len * 100 : 0; Ln(xs[i], y2, xs[i + 1], y1, th.text, 1); T(xs[i] + (xs[i + 1] - xs[i]) * 0.3, y1 + 14, pnRound2(Math.abs(sl)).toFixed(2) + '%', { size: 11, fill: th.yellow }); }
        else if (r[2] === 'seg') { for (let i = 0; i + 1 < N; i++) T((xs[i] + xs[i + 1]) / 2, yc, pnRound2(S[i + 1].s - S[i].s).toFixed(2), { size: 12, rot: xs[i + 1] - xs[i] < 44 ? -90 : undefined }); xs.forEach(x => Ln(x, y1, x, y2, th.text, 0.8)); }
        else if (r[2] === 'names') xs.forEach((x, i) => T(x, yc, S[i].name, { rot: -90, fill: th.red, size: 12, weight: 'bold' }));
        else if (r[2] === 'line') Ln(x0, yc, xs[N - 1], yc, th.green, 2);
        else if (r[2] === 'line2') Ln(x0, yc, xs[N - 1], yc, th.red, 2);
        y = y2;
    });
    Ln(xL, y, xEnd, y, th.grid, 1.3); Ln(xL, tTop, xL, y, th.grid, 1.3); Ln(xEnd, tTop, xEnd, y, th.grid, 1.3); Ln(L0 + 10, tTop, L0 + 10, y, th.grid, 1.3);
    prims.unshift(...xs.map(x => ({ t: 'line', x1: x, y1: bot, x2: x, y2: y, c: th.gray, w: 0.8 })));
    return { prims, width: Math.ceil(W), height: Math.ceil(y + 30), theme: th };
}
const grSecOpts = { sx: 1000, sy: 200, zoom: 8, white: false, interval: 20, prefix: 'MC1.' };
function grOpenSection(pts) {
    const z = grMgr || gradingZones[0];
    if (!z) { setCommandText('Command: Hãy tạo khu san nền trước (cần cao độ thiết kế).'); return; }
    grSectionState = { zone: z, pts };
    let el = document.getElementById('gr-section'); if (el) el.remove();
    el = document.createElement('div'); el.id = 'gr-section';
    el.innerHTML = `<div class="panel-header"><span id="gr-sec-title">📈 Mặt cắt san nền</span><button class="close-btn" id="gr-sec-close">✕</button></div>
        <div class="pn-prof-bar"><label>Khu <select id="gr-sec-zone" class="pn-in">${gradingZones.map(q => `<option value="${q.id}"${q === z ? ' selected' : ''}>${q.name}</option>`).join('')}</select></label>
            <label>Tỉ lệ X 1/<input id="gr-sec-sx" class="pn-in" value="${grSecOpts.sx}" style="width:52px"></label><label>Y 1/<input id="gr-sec-sy" class="pn-in" value="${grSecOpts.sy}" style="width:46px"></label>
            <label>Cọc cách <input id="gr-sec-int" class="pn-in" value="${grSecOpts.interval}" style="width:38px"> m</label><label>Tên cọc <input id="gr-sec-pre" class="pn-in" value="${grSecOpts.prefix}" style="width:52px"></label>
            <button id="gr-sec-place">📌 Đưa lên bản vẽ</button><button id="gr-sec-svg">⬇ SVG</button></div><div class="pn-prof-view" id="gr-sec-view"></div>`;
    document.body.appendChild(el); el.style.display = 'flex';
    if (window.cadMakeFloating) window.cadMakeFloating(el); if (window.cadBringToFront) cadBringToFront(el);
    el.addEventListener('keydown', e => e.stopPropagation());
    document.getElementById('gr-sec-close').onclick = () => { el.style.display = 'none'; };
    const upd = () => {
        const g = id => parseFloat(document.getElementById(id).value);
        if (g('gr-sec-sx') > 0) grSecOpts.sx = g('gr-sec-sx'); if (g('gr-sec-sy') > 0) grSecOpts.sy = g('gr-sec-sy'); if (g('gr-sec-int') >= 0) grSecOpts.interval = g('gr-sec-int'); grSecOpts.prefix = document.getElementById('gr-sec-pre').value || 'MC1.';
        grSectionState.zone = gradingZones.find(q => String(q.id) === document.getElementById('gr-sec-zone').value) || z; grRenderSection();
    };
    ['gr-sec-zone', 'gr-sec-sx', 'gr-sec-sy', 'gr-sec-int', 'gr-sec-pre'].forEach(id => document.getElementById(id).addEventListener('change', upd));
    document.getElementById('gr-sec-place').onclick = () => { el.style.display = 'none'; grPlacePending = (x, y) => { const r = grSectionBuild(false); pnPlacePrims(r, x, y, { prefix: 'SAN_NEN_MC', what: 'mặt cắt san nền' }); }; setTool('gr-place'); };
    document.getElementById('gr-sec-svg').onclick = () => { const r = grSectionBuild(true); expDownload(new TextEncoder().encode(pnPrimsToSVG(r)), 'mat-cat-san-nen.svg', 'image/svg+xml'); };
    grRenderSection();
}
function grSectionBuild(forScreen) {
    const st = grSectionState, sec = grSectionData(st.zone, st.pts, grSecOpts.interval, grSecOpts.prefix);
    return grSectionPrims(st.zone, sec, { sx: grSecOpts.sx, sy: grSecOpts.sy, zoom: forScreen ? grSecOpts.zoom : PN_DRAW_ZOOM, white: false, name: st.zone.name });
}
function grRenderSection() {
    const v = document.getElementById('gr-sec-view'); if (!v || !grSectionState) return;
    const r = grSectionBuild(true); v.innerHTML = pnPrimsToSVG(r);
}

/** Nút trên ribbon cần có khu san nền. */
function grBtn(what) {
    const z = grMgr || gradingZones[0];
    if (what === 'manager') { grOpenManager(z); return; }
    if (!z) { setCommandText('Command: Chưa có khu san nền — dùng "Vẽ biên khu" hoặc "Từ polyline đang chọn" trước.'); return; }
    if (what === 'tables') grOpenTablesDialog(z); else if (what === 'csv') grExportCsv(z); else if (what === 'section') setTool('gr-section'); else if (what === '3d') gr3dToggle();
}
