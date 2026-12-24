/* =========================================================================================
 * BẢNG TỔNG HỢP THÔNG SỐ HỐ GA (GIẾNG THU) VÀ CỐNG — gom theo tuyến
 *
 *  Mỗi tuyến một nhóm: "TUYẾN SỐ n (TỪ <đầu> ĐẾN <cuối> [ĐẤU NỐI VÀO <hố ga tuyến khác>])", các hàng là hố ga theo thứ tự dòng chảy:
 *   Thông số hố ga: tên, loại hố ga, CĐ đỉnh, CĐ đáy (đỏ), KC lẻ (khoảng cách tâm hố ga trước → sau);
 *   Thông số cống (đoạn cống đi vào hố ga đó; hàng đầu: đoạn cống đi ra): chiều dài cống (= KC lẻ − kích thước LÒNG hố ga; chiều dày thành vẫn thể hiện ở mặt bằng, 3D, IFC), đường kính,
 *   loại cống, độ dốc (âm = dốc xuống theo chiều chảy), CĐ đáy cống tại hố ga đó.
 *  Hàng đấu nối (hố ga dùng chung với tuyến khác) tên màu đỏ; CĐ đáy hố ga của hàng đấu nối lấy theo cao độ đáy cống đấu vào.
 *  Đặt lên bản vẽ thành đối tượng CAD (lưới vàng, tiêu đề đỏ) hoặc xuất CSV.
 * ========================================================================================= */

const PNS = { opts: { term: 'GT', subtractMh: true, slopeFmt: 'frac' } };

function pnSummaryTerm(o) { return o.term === 'GT' ? { long: 'GIẾNG THU', name: 'giếng thu', abbr: 'GT' } : { long: 'HỐ GA', name: 'hố ga', abbr: 'HG' }; }

/** Mô hình bảng: [{ title, rows:[{name,type,top,bottom,kc,len,dn,kind,slope,inv,junction}] }] cho các tuyến thoát nước. */
function pnSummaryModel(o) {
    o = Object.assign({}, PNS.opts, o || {});
    const nets = pipeNets.filter(n => n.kind === 'drain' && n.nodes.length >= 2);
    if (nets.length) pnComputeAll();
    const groups = [];
    nets.forEach((net, k) => {
        const C = net.calc, P = net.params, N = net.nodes.length, rows = [];
        for (let i = 0; i < N; i++) {
            const nd = net.nodes[i], c = C.nodes[i], pi = i === 0 ? 0 : i - 1, pipe = net.pipes[pi], cp = C.pipes[pi];
            const kc = i === 0 ? 0 : cp.len;
            // chiều dài cống = KC lẻ − kích thước LÒNG hố ga (chiều dày thành chỉ để thể hiện, không trừ)
            const len = i === 0 ? null : (o.subtractMh ? Math.max(0, cp.len - (C.nodes[i - 1].mhL + c.mhL) / 2) : cp.len);
            const inv = i === 0 ? cp.invA : cp.invB, junction = !!nd.tied;
            const slopePct = cp.len > 1e-9 ? (cp.invA - cp.invB) / cp.len * 100 : 0;
            rows.push({ name: nd.name, type: nd.type || P.mhType || 'Loại 1', top: c.top, bottom: junction ? inv : c.bottom, kc, len, dn: pipe.dn, kind: pipe.kind || P.pipeKind || 'VH', slope: -slopePct, inv, junction });
        }
        const own = net.nodes.filter(nd => !nd.tied), first = net.nodes[0], last = net.nodes[N - 1], endOwn = own[own.length - 1] || last;
        let title = `TUYẾN SỐ ${k + 1} (`;
        title += net.tieStart ? `NHÁNH TỪ ${first.name} ĐẾN ${endOwn.name}` : `TỪ ${(own[0] || first).name} ĐẾN ${endOwn.name}`;
        if (net.tieEnd) title += ` ĐẤU NỐI VÀO ${last.name}`;
        groups.push({ net, title: title + ')', rows });
    });
    return groups;
}
const pnsF2 = v => (v === null || v === undefined || isNaN(v)) ? '' : pnRound2(v).toFixed(2);   // cùng cách làm tròn với bảng số liệu (3.455 -> 3.46)
const pnsSlopeFrac = v => ((v / 100) < 0 ? '-' : '') + Math.abs(v / 100).toFixed(4);
function pnsSlopeText(v, o) { return o.slopeFmt === 'pct' ? (Math.round(v * 100) / 100).toFixed(2) : pnsSlopeFrac(v); }
function pnsRowCells(r, o) {
    return [r.name, r.type, pnsF2(r.top), pnsF2(r.bottom), pnsF2(r.kc), r.len === null ? '' : pnsF2(r.len), String(r.dn), r.kind, pnsSlopeText(r.slope, o), pnsF2(r.inv)];
}
function pnsHeaders(o) {
    const t = pnSummaryTerm(o);
    return [[`Tên`, t.name], [`Loại`, 'hố ga'], ['CĐ đỉnh', t.abbr], ['CĐ đáy', t.abbr], ['KC lẻ', t.abbr], ['Chiều dài', 'cống'], ['Đường', 'kính'], ['Loại', 'cống'], ['Độ dốc', o.slopeFmt === 'pct' ? '(%)' : '(m/m)'], ['CĐ đáy', 'cống']];
}

// ------------------------------------------------------------------------------------------
// Bảng (HTML) trong cửa sổ
// ------------------------------------------------------------------------------------------
function pnsHtml(o) {
    const G = pnSummaryModel(o), t = pnSummaryTerm(o), H = pnsHeaders(o), esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    if (!G.length) return '<div class="pn-empty">Chưa có tuyến thoát nước (cần ít nhất 2 hố ga).</div>';
    let h = `<table class="pns-table"><tr><th colspan="5">THÔNG SỐ ${t.long}</th><th colspan="5">THÔNG SỐ CỐNG</th></tr><tr>` +
        H.map((x, i) => `<th${i === 3 ? ' class="red"' : ''}>${x[0]}<br>${x[1]}</th>`).join('') + '</tr>';
    G.forEach(g => {
        h += `<tr><td colspan="10" class="pns-route">${esc(g.title)}</td></tr>`;
        g.rows.forEach(r => { const c = pnsRowCells(r, Object.assign({}, PNS.opts, o)); h += '<tr>' + c.map((v, i) => `<td${(i === 3 || (i === 0 && r.junction)) ? ' class="red"' : ''}>${esc(v)}</td>`).join('') + '</tr>'; });
    });
    return h + '</table>';
}
function pnOpenSummary() {
    let el = document.getElementById('pn-summary');
    if (!el) {
        el = document.createElement('div'); el.id = 'pn-summary';
        el.innerHTML = `<div class="panel-header"><span>📊 Bảng tổng hợp thông số hố ga và cống</span><button class="close-btn" id="pns-close">✕</button></div>
            <div class="pn-bar"><label>Gọi là <select id="pns-term" class="pn-in"><option value="GT">giếng thu (GT)</option><option value="HG">hố ga (HG)</option></select></label>
                <label title="Chiều dài cống = KC lẻ − (kích thước LÒNG hố ga trước + sau) / 2. Chiều dày thành hố ga vẫn được thể hiện nhưng không trừ vào chiều dài cống"><input type="checkbox" id="pns-sub" checked> Chiều dài cống trừ kích thước lòng hố ga</label>
                <label>Độ dốc <select id="pns-slope" class="pn-in"><option value="frac">m/m (-0.0050)</option><option value="pct">% (-0.50)</option></select></label>
                <button id="pns-place">📌 Đặt lên bản vẽ</button><button id="pns-csv">⬇ CSV</button></div>
            <div class="pns-body" id="pns-body"></div>`;
        document.body.appendChild(el);
        el.addEventListener('keydown', e => e.stopPropagation());
        document.getElementById('pns-close').onclick = () => { el.style.display = 'none'; };
        const read = () => { PNS.opts = { term: document.getElementById('pns-term').value, subtractMh: document.getElementById('pns-sub').checked, slopeFmt: document.getElementById('pns-slope').value }; pnsRender(); };
        ['pns-term', 'pns-sub', 'pns-slope'].forEach(id => document.getElementById(id).addEventListener('change', read));
        document.getElementById('pns-csv').onclick = pnsCsv;
        document.getElementById('pns-place').onclick = () => { el.style.display = 'none'; grPlacePending = (x, y) => { const r = pnsPrims(); pnPlacePrims(r, x, y, { prefix: 'THOAT_NUOC_BANG', what: 'bảng tổng hợp cống - hố ga' }); }; setTool('gr-place'); };
        if (window.cadMakeFloating) window.cadMakeFloating(el);
    }
    // mặc định "giếng thu" nếu tên hố ga bắt đầu bằng GT
    const firstDrain = pipeNets.find(n => n.kind === 'drain');
    if (firstDrain && !el.dataset.init) { PNS.opts.term = /^GT/i.test(firstDrain.params.prefix || '') ? 'GT' : 'HG'; el.dataset.init = '1'; }
    document.getElementById('pns-term').value = PNS.opts.term; document.getElementById('pns-sub').checked = PNS.opts.subtractMh; document.getElementById('pns-slope').value = PNS.opts.slopeFmt;
    el.style.display = 'flex'; if (window.cadBringToFront) cadBringToFront(el);
    pnsRender();
}
function pnsRender() { const b = document.getElementById('pns-body'); if (b) b.innerHTML = pnsHtml(PNS.opts); }

// ------------------------------------------------------------------------------------------
// CSV
// ------------------------------------------------------------------------------------------
function pnsCsv() {
    const o = PNS.opts, G = pnSummaryModel(o), t = pnSummaryTerm(o), q = v => '"' + String(v).replace(/"/g, '""') + '"', rows = [];
    rows.push([`THÔNG SỐ ${t.long}`, '', '', '', '', 'THÔNG SỐ CỐNG']);
    rows.push(pnsHeaders(o).map(h => h.join(' ')));
    G.forEach(g => { rows.push([g.title]); g.rows.forEach(r => rows.push(pnsRowCells(r, o))); });
    expDownload(new TextEncoder().encode('\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n')), 'bang-tong-hop-cong-ho-ga.csv', 'text/csv');
    setCommandText('Command: Đã xuất CSV bảng tổng hợp cống - hố ga (mở bằng Excel).');
}

// ------------------------------------------------------------------------------------------
// Đối tượng vẽ (đặt lên bản vẽ)
// ------------------------------------------------------------------------------------------
function pnsPrims() {
    const o = PNS.opts, G = pnSummaryModel(o), t = pnSummaryTerm(o), H = pnsHeaders(o), mm = PN_DRAW_ZOOM;
    const W = [21, 18, 17, 17, 17, 19, 17, 16, 19, 19], X = []; W.reduce((a, w, i) => (X[i] = a, a + w), 0);
    const tot = W.reduce((a, b) => a + b, 0), RH = 6.5, prims = [];
    const rect = (x, y, w, h) => prims.push({ t: 'rect', x: x * mm, y: y * mm, w: w * mm, h: h * mm, c: GR_TBL.grid, sw: 1 });
    const text = (x, y, w, h, txt, c, a) => { if (txt === '' || txt === null || txt === undefined) return; const tx = a === 'start' ? x + 1.5 : x + w / 2; prims.push({ t: 'text', x: tx * mm, y: (y + h / 2) * mm, txt: String(txt), size: 12, c: c || GR_TBL.text, anchor: a || 'middle' }); };
    const text2 = (x, y, w, h, l1, l2, c) => { prims.push({ t: 'text', x: (x + w / 2) * mm, y: (y + h * 0.3) * mm, txt: l1, size: 12, c, anchor: 'middle' }); prims.push({ t: 'text', x: (x + w / 2) * mm, y: (y + h * 0.72) * mm, txt: l2, size: 12, c, anchor: 'middle' }); };
    if (!G.length) return { prims, width: 10, height: 10 };
    let y = 0;
    rect(X[0], y, X[5] - X[0], RH + 0.5); text(X[0], y, X[5] - X[0], RH + 0.5, `THÔNG SỐ ${t.long}`, GR_TBL.head);
    rect(X[5], y, tot - X[5], RH + 0.5); text(X[5], y, tot - X[5], RH + 0.5, 'THÔNG SỐ CỐNG', GR_TBL.head); y += RH + 0.5;
    H.forEach((h, i) => { rect(X[i], y, W[i], 11); text2(X[i], y, W[i], 11, h[0], h[1], i === 3 ? GR_TBL.head : GR_TBL.text); }); y += 11;
    G.forEach(g => {
        rect(0, y, tot, RH); text(0, y, tot, RH, g.title, GR_TBL.text, 'start'); y += RH;
        g.rows.forEach(r => {
            const c = pnsRowCells(r, o);
            c.forEach((v, i) => { rect(X[i], y, W[i], RH); text(X[i], y, W[i], RH, v, (i === 3 || (i === 0 && r.junction)) ? GR_TBL.head : GR_TBL.text); });
            y += RH;
        });
    });
    return { prims, width: Math.ceil(tot * mm), height: Math.ceil(y * mm) };
}
