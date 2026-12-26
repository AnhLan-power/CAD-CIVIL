/* =========================================================================================
 * THỐNG KÊ KHỐI LƯỢNG VẬT TƯ CẤP NƯỚC
 *
 *  1) ĐƯỜNG ỐNG: gom theo vật liệu và đường kính DN — số đoạn, chiều dài theo mặt bằng và chiều dài thực (kể độ dốc).
 *  2) PHỤ KIỆN: gom theo loại, kích thước (DN hoặc DN×DN2), vật liệu — số lượng và vị trí. Gồm van, tê (kể cả tê tại chỗ rẽ nhánh,
 *     kích thước nhánh lấy theo ống nhánh), côn thu, bịt, trụ cứu hoả, đồng hồ, van xả cặn/khí, co (cút) — co tại điểm gãy tự quy
 *     về cấp góc gần nhất (11.25°, 22.5°, 30°, 45°, 60°, 90°).
 *  3) KHỐI LƯỢNG ĐÀO – ĐẮP RÃNH ỐNG (tuỳ chọn, tham khảo): bề rộng đáy rãnh = đường kính ngoài + 2 × bề rộng mỗi bên, lớp cát đệm,
 *     mái dốc rãnh; đào đất, cát đệm, thể tích ống chiếm chỗ, đắp lại — theo từng DN.
 *  Xem trong bảng, đặt lên bản vẽ (đối tượng CAD) hoặc xuất CSV (Excel).
 * ========================================================================================= */

const WBQ = { opts: { byRoute: false, bends: true, trench: true, side: 0.3, bed: 0.1, slope: 0 } };
const WBQ_BEND_CLASSES = [11.25, 22.5, 30, 45, 60, 90];
/** Vật liệu mặc định của phụ kiện (sửa được ở cột "Vật liệu PK" trong bảng quản lý). */
function wbqDefaultMaterial(type, pipeMaterial) {
    return ({ valve: 'Gang', wash: 'Gang', air: 'Gang', hydrant: 'Gang', tee: 'Gang', elbow: 'Gang', meter: 'Đồng', cap: pipeMaterial || 'HDPE', reducer: pipeMaterial || 'HDPE' })[type] || (pipeMaterial || '');
}
const wbqR2 = v => pnRound2(v);
const wbqF2 = v => wbqR2(v).toFixed(2);

/** Mô hình thống kê. */
function pnBoqModel(o) {
    o = Object.assign({}, WBQ.opts, o || {});
    const nets = pipeNets.filter(n => n.kind === 'water' && n.nodes.length >= 2);
    if (nets.length) pnComputeAll();
    const add = (map, key, init, upd) => { let r = map.get(key); if (!r) map.set(key, r = init); upd(r); return r; };
    const groups = [], tot = { pipes: new Map(), fit: new Map(), trench: new Map() };
    nets.forEach(net => {
        const C = net.calc, P = net.params, g = { net, pipes: new Map(), fit: new Map(), trench: new Map() };
        // ---- ống + rãnh ----
        net.pipes.forEach((p, i) => {
            const c = C.pipes[i], lenPlan = c.len, lenReal = Math.hypot(c.len, c.invA - c.invB), key = (p.material || '') + '|' + p.dn;
            [g.pipes, tot.pipes].forEach(m => add(m, key, { material: p.material || '', dn: p.dn, count: 0, lenPlan: 0, lenReal: 0 }, r => { r.count++; r.lenPlan += lenPlan; r.lenReal += lenReal; }));
            if (o.trench) {
                const D = p.dn / 1000 + 2 * (P.wall || 0), H = ((C.nodes[i].fin - (c.invA - o.bed)) + (C.nodes[i + 1].fin - (c.invB - o.bed))) / 2, b = D + 2 * o.side;
                const vDig = (b + o.slope * H) * H * lenPlan, vBed = b * o.bed * lenPlan, vPipe = Math.PI * D * D / 4 * lenPlan;
                [g.trench, tot.trench].forEach(m => add(m, p.dn, { dn: p.dn, len: 0, dig: 0, bed: 0, pipe: 0, back: 0 }, r => { r.len += lenPlan; r.dig += vDig; r.bed += vBed; r.pipe += vPipe; r.back += vDig - vBed - vPipe; }));
            }
        });
        // ---- phụ kiện ----
        const addFit = (name, size, material, pos) => [g.fit, tot.fit].forEach(m => add(m, name + '|' + size + '|' + material, { name, size, material, count: 0, pos: [] }, r => { r.count++; r.pos.push(pos); }));
        net.nodes.forEach((n, i) => {
            if (n.tied) return;                                      // nút đấu nối: phụ kiện đã tính ở tuyến gốc
            const adj = net.pipes[Math.min(i, net.pipes.length - 1)], dn = adj.dn, pm = adj.material || P.material, c = C.nodes[i];
            const f = n.kind === 'fitting' ? n.fitting : null;
            const branchDn = () => { let b = null; pipeNets.forEach(q => { if (q.kind !== 'water') return; if (q.tieStart && q.tieStart.nodeId === n.id && q.pipes[0]) b = q.pipes[0].dn; if (q.tieEnd && q.tieEnd.nodeId === n.id && q.pipes.length) b = q.pipes[q.pipes.length - 1].dn; }); return b; };
            const mat = type => n.fmat || wbqDefaultMaterial(type, pm);
            if (f && f !== 'elbow') {
                let size = String(dn);
                if (f === 'tee') size = dn + '×' + (n.dn2 || branchDn() || dn);
                else if (f === 'reducer') size = dn + '×' + (n.dn2 || dn);
                addFit(PN_FITTINGS[f].name, size, mat(f), n.name);
            } else if (i > 0 && i < net.nodes.length - 1) {          // co (cút) tại điểm gãy
                const dev = Math.abs(180 - c.angle);
                if ((f === 'elbow' || (o.bends && dev >= 1.0)) && dev > 0.01) {
                    const cls = WBQ_BEND_CLASSES.reduce((a, b) => Math.abs(b - dev) < Math.abs(a - dev) ? b : a, WBQ_BEND_CLASSES[0]);
                    addFit('Co ' + (dev > 100 ? Math.round(dev) : cls) + '°', String(dn), mat('elbow'), n.name);
                } else if (f === 'elbow') addFit('Co', String(dn), mat('elbow'), n.name);
            } else if (f === 'elbow') addFit('Co', String(dn), mat('elbow'), n.name);
        });
        groups.push(g);
    });
    const sortPipes = m => Array.from(m.values()).sort((a, b) => a.material.localeCompare(b.material) || a.dn - b.dn);
    const sortFit = m => Array.from(m.values()).sort((a, b) => a.name.localeCompare(b.name, 'vi') || a.size.localeCompare(b.size, undefined, { numeric: true }));
    const sortTr = m => Array.from(m.values()).sort((a, b) => a.dn - b.dn);
    return { o, groups: groups.map(g => ({ net: g.net, pipes: sortPipes(g.pipes), fit: sortFit(g.fit), trench: sortTr(g.trench) })), total: { pipes: sortPipes(tot.pipes), fit: sortFit(tot.fit), trench: sortTr(tot.trench) } };
}

// ------------------------------------------------------------------------------------------
// Bảng (dạng "cột + hàng") dùng chung cho HTML, CAD và CSV
// ------------------------------------------------------------------------------------------
const wbqPosTxt = pos => { const u = Array.from(new Set(pos)); return u.length > 6 ? u.slice(0, 6).join(', ') + ` … (+${u.length - 6})` : u.join(', '); };
function wbqTables(M) {
    const o = M.o, T = [];
    const pipeRows = (list, prefix) => list.map((r, i) => [prefix === undefined ? String(i + 1) : prefix + (i + 1), `Ống ${r.material || ''} D${r.dn}`.trim(), r.material || '', String(r.dn), String(r.count), wbqF2(r.lenPlan), wbqF2(r.lenReal)]);
    const sum = (list, k) => list.reduce((s, r) => s + r[k], 0);
    // ---- 1) ống ----
    const rowsP = [], tags = [];
    if (o.byRoute && M.groups.length > 1) {
        M.groups.forEach(g => { rowsP.push({ group: g.net.name }); pipeRows(g.pipes).forEach(r => rowsP.push(r)); rowsP.push({ sub: ['', 'Cộng ' + g.net.name, '', '', String(sum(g.pipes, 'count')), wbqF2(sum(g.pipes, 'lenPlan')), wbqF2(sum(g.pipes, 'lenReal'))] }); });
        rowsP.push({ sub: ['', 'TỔNG CỘNG', '', '', String(sum(M.total.pipes, 'count')), wbqF2(sum(M.total.pipes, 'lenPlan')), wbqF2(sum(M.total.pipes, 'lenReal'))] });
    } else {
        pipeRows(M.total.pipes).forEach(r => rowsP.push(r));
        rowsP.push({ sub: ['', 'TỔNG CỘNG', '', '', String(sum(M.total.pipes, 'count')), wbqF2(sum(M.total.pipes, 'lenPlan')), wbqF2(sum(M.total.pipes, 'lenReal'))] });
    }
    T.push({ id: 'pipes', title: 'THỐNG KÊ ĐƯỜNG ỐNG CẤP NƯỚC', cols: ['STT', 'Tên vật tư', 'Vật liệu', 'DN (mm)', 'Số đoạn', 'L mặt bằng (m)', 'L thực (m)'], w: [12, 44, 24, 20, 18, 28, 26], align: ['mid', 'start', 'mid', 'mid', 'mid', 'end', 'end'], rows: rowsP });
    // ---- 2) phụ kiện ----
    const fitRows = (list) => list.map((r, i) => [String(i + 1), r.name, r.size, r.material, String(r.count), wbqPosTxt(r.pos)]);
    const rowsF = [];
    if (o.byRoute && M.groups.length > 1) {
        M.groups.forEach(g => { rowsF.push({ group: g.net.name }); fitRows(g.fit).forEach(r => rowsF.push(r)); rowsF.push({ sub: ['', 'Cộng ' + g.net.name, '', '', String(sum(g.fit, 'count')), ''] }); });
        rowsF.push({ sub: ['', 'TỔNG CỘNG', '', '', String(sum(M.total.fit, 'count')), ''] });
    } else { fitRows(M.total.fit).forEach(r => rowsF.push(r)); rowsF.push({ sub: ['', 'TỔNG CỘNG', '', '', String(sum(M.total.fit, 'count')), ''] }); }
    T.push({ id: 'fit', title: 'THỐNG KÊ PHỤ KIỆN CẤP NƯỚC', cols: ['STT', 'Phụ kiện', 'Kích thước DN (mm)', 'Vật liệu', 'Số lượng', 'Vị trí'], w: [12, 40, 34, 24, 20, 70], align: ['mid', 'start', 'mid', 'mid', 'mid', 'start'], rows: rowsF });
    // ---- 3) rãnh ----
    if (o.trench) {
        const tr = M.total.trench, rowsT = tr.map((r, i) => [String(i + 1), 'D' + r.dn, wbqF2(r.len), wbqF2(r.dig), wbqF2(r.bed), wbqF2(r.pipe), wbqF2(r.back)]);
        rowsT.push({ sub: ['', 'TỔNG CỘNG', wbqF2(sum(tr, 'len')), wbqF2(sum(tr, 'dig')), wbqF2(sum(tr, 'bed')), wbqF2(sum(tr, 'pipe')), wbqF2(sum(tr, 'back'))] });
        T.push({ id: 'trench', title: `KHỐI LƯỢNG ĐÀO - ĐẮP RÃNH ỐNG (tham khảo: rộng thêm ${o.side} m mỗi bên, cát đệm ${o.bed} m, mái dốc 1:${o.slope})`, cols: ['STT', 'Đường kính', 'Chiều dài (m)', 'Đào đất (m3)', 'Cát đệm (m3)', 'Ống chiếm chỗ (m3)', 'Đắp lại (m3)'], w: [12, 26, 28, 28, 28, 34, 28], align: ['mid', 'mid', 'end', 'end', 'end', 'end', 'end'], rows: rowsT });
    }
    return T;
}

function wbqHtml(M) {
    const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    if (!M.groups.length) return '<div class="pn-empty">Chưa có tuyến cấp nước (cần ít nhất 2 điểm).</div>';
    return wbqTables(M).map(t => {
        let h = `<table class="pns-table" style="margin-bottom:14px"><tr><th colspan="${t.cols.length}">${esc(t.title)}</th></tr><tr>${t.cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr>`;
        t.rows.forEach(r => {
            if (r.group) h += `<tr><td colspan="${t.cols.length}" class="pns-route">${esc(r.group)}</td></tr>`;
            else { const row = r.sub || r, b = r.sub ? ' style="font-weight:bold"' : ''; h += '<tr' + b + '>' + row.map((v, i) => `<td${t.align[i] === 'start' ? ' style="text-align:left"' : (t.align[i] === 'end' ? ' style="text-align:right"' : '')}>${esc(v)}</td>`).join('') + '</tr>'; }
        });
        return h + '</table>';
    }).join('');
}
function wbqCsv(M) {
    const q = v => '"' + String(v).replace(/"/g, '""') + '"', rows = [];
    wbqTables(M).forEach(t => { rows.push([t.title]); rows.push(t.cols); t.rows.forEach(r => rows.push(r.group ? [r.group] : (r.sub || r))); rows.push([]); });
    expDownload(new TextEncoder().encode('\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n')), 'thong-ke-vat-tu-cap-nuoc.csv', 'text/csv');
    setCommandText('Command: Đã xuất CSV thống kê vật tư cấp nước (mở bằng Excel).');
}
/** Đối tượng vẽ (đặt lên bản vẽ): các bảng xếp dọc, cách 10 mm. */
function wbqPrims(M) {
    const mm = PN_DRAW_ZOOM, RH = 6.5, prims = []; let y = 0, W = 0;
    const rect = (x, yy, w, h) => prims.push({ t: 'rect', x: x * mm, y: yy * mm, w: w * mm, h: h * mm, c: GR_TBL.grid, sw: 1 });
    const txt = (x, yy, w, h, s, c, a) => { if (s === '' || s === undefined) return; prims.push({ t: 'text', x: (a === 'start' ? x + 1.5 : (a === 'end' ? x + w - 1.5 : x + w / 2)) * mm, y: (yy + h / 2) * mm, txt: String(s), size: 12, c: c || GR_TBL.text, anchor: a || 'middle' }); };
    wbqTables(M).forEach(t => {
        const tot = t.w.reduce((a, b) => a + b, 0), X = []; t.w.reduce((a, w, i) => (X[i] = a, a + w), 0); W = Math.max(W, tot);
        rect(0, y, tot, RH + 0.5); txt(0, y, tot, RH + 0.5, t.title, GR_TBL.head); y += RH + 0.5;
        t.cols.forEach((c, i) => { rect(X[i], y, t.w[i], RH); txt(X[i], y, t.w[i], RH, c, GR_TBL.head); }); y += RH;
        t.rows.forEach(r => {
            if (r.group) { rect(0, y, tot, RH); txt(0, y, tot, RH, r.group, GR_TBL.text, 'start'); }
            else (r.sub || r).forEach((v, i) => { rect(X[i], y, t.w[i], RH); txt(X[i], y, t.w[i], RH, v, undefined, t.align[i] === 'mid' ? 'middle' : t.align[i]); });
            y += RH;
        });
        y += 10;
    });
    return { prims, width: Math.ceil(W * mm), height: Math.ceil(Math.max(0, y - 10) * mm) };
}

// ------------------------------------------------------------------------------------------
// Cửa sổ
// ------------------------------------------------------------------------------------------
function pnOpenBoq() {
    let el = document.getElementById('pn-boq');
    if (!el) {
        el = document.createElement('div'); el.id = 'pn-boq';
        el.innerHTML = `<div class="panel-header"><span>📦 Thống kê khối lượng vật tư cấp nước</span><button class="close-btn" id="wbq-close">✕</button></div>
            <div class="pn-bar"><label>Gom theo <select id="wbq-by" class="pn-in"><option value="all">toàn mạng</option><option value="route">từng tuyến + tổng</option></select></label>
                <label title="Mỗi điểm gãy tính 1 co (cút) theo cấp góc gần nhất"><input type="checkbox" id="wbq-bends" checked> Co tại điểm gãy</label>
                <label><input type="checkbox" id="wbq-tr" checked> Khối lượng rãnh ống</label>
                <label>rộng thêm <input id="wbq-side" class="pn-in" value="0.3" style="width:38px"> m/bên</label><label>cát đệm <input id="wbq-bed" class="pn-in" value="0.1" style="width:38px"> m</label><label>mái 1: <input id="wbq-slope" class="pn-in" value="0" style="width:34px"></label>
                <button id="wbq-place">📌 Đặt lên bản vẽ</button><button id="wbq-csv">⬇ CSV</button></div>
            <div class="pns-body" id="wbq-body"></div>`;
        document.body.appendChild(el);
        el.addEventListener('keydown', e => e.stopPropagation());
        document.getElementById('wbq-close').onclick = () => { el.style.display = 'none'; };
        const num = id => { const v = parseFloat(document.getElementById(id).value.replace(',', '.')); return isNaN(v) ? 0 : Math.max(0, v); };
        const read = () => { WBQ.opts = { byRoute: document.getElementById('wbq-by').value === 'route', bends: document.getElementById('wbq-bends').checked, trench: document.getElementById('wbq-tr').checked, side: num('wbq-side'), bed: num('wbq-bed'), slope: num('wbq-slope') }; wbqRender(); };
        ['wbq-by', 'wbq-bends', 'wbq-tr', 'wbq-side', 'wbq-bed', 'wbq-slope'].forEach(id => document.getElementById(id).addEventListener('change', read));
        document.getElementById('wbq-csv').onclick = () => wbqCsv(pnBoqModel());
        document.getElementById('wbq-place').onclick = () => { el.style.display = 'none'; grPlacePending = (x, y) => pnPlacePrims(wbqPrims(pnBoqModel()), x, y, { prefix: 'CAP_NUOC_BANG', what: 'bảng thống kê vật tư cấp nước' }); setTool('gr-place'); };
        if (window.cadMakeFloating) window.cadMakeFloating(el);
    }
    el.style.display = 'flex'; if (window.cadBringToFront) cadBringToFront(el);
    wbqRender();
}
function wbqRender() { const b = document.getElementById('wbq-body'); if (b) b.innerHTML = wbqHtml(pnBoqModel()); }
