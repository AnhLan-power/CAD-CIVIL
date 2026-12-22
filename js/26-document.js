/* =========================================================================================
 * TÀI LIỆU (bản vẽ hiện hành): kiểm tra nội dung, đặt lại khi mở bản vẽ mới
 *
 *  Vấn đề đã gặp: mở file mới chỉ thay phần "bản vẽ nhập", còn Corridor/Surface/đối tượng đã tạo vẫn nằm trong cảnh,
 *  trong khi gốc toạ độ của cảnh dời theo file mới -> bản cũ hiện lệch cạnh bản mới. Giờ mở file = bản vẽ mới.
 * ========================================================================================= */
function appHasContent() {
    return entities.size > 0 || (typeof pipeNets !== 'undefined' && pipeNets.length > 0) || !!currentSurface ||
        (typeof surfaceRegistry !== 'undefined' && surfaceRegistry.length > 0) || (typeof gradingZones !== 'undefined' && gradingZones.length > 0);
}
function appResetDocument() {
    if (typeof setTool === 'function') setTool('select');
    // đối tượng vẽ
    entities.forEach(e => {
        if (e.object.parent) e.object.parent.remove(e.object);
        e.object.traverse && e.object.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
    });
    entities.clear(); selectedIds.clear(); undoStack.length = 0; redoStack.length = 0;
    // layer
    layers.clear();
    layers.set('0', { name: '0', color: DRAW_COLOR, visible: true, locked: false, importObject3D: null });
    layerEnsure(layers.get('0'));
    currentLayerName = '0'; currentDrawColor = DRAW_COLOR; layerCounter = 1;
    // bản vẽ nhập, chữ, điểm cao độ
    if (currentModel) { scene.remove(currentModel); currentModel = null; }
    textOverlay.innerHTML = ''; textElements = []; importedElevationPoints = []; importedModel = null; importSession = null;
    if (typeof xrefClosePanel === 'function') xrefClosePanel();
    // Surface + danh sách Surface
    removeSurface();
    if (typeof surfaceRegistry !== 'undefined') { surfaceRegistry = []; srfRenderList(); }
    // mạng lưới cấp thoát nước
    pipeNets = []; pnSel = null; pnMgrNet = null;
    pnRefresh();
    if (typeof gradingZones !== 'undefined') { gradingZones = []; grMgr = null; grRebuildGraphics(); if (typeof gr3dRebuild === 'function') gr3dRebuild(); }
    ['pn-profile', 'pn-panel', 'gr-panel', 'gr-section'].forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
    renderLayersPanel();
    if (typeof renderSurfacePanel === 'function') renderSurfacePanel();
    if (typeof renderPointsPanel === 'function') renderPointsPanel();
    if (typeof rebuildSnapCandidates === 'function') rebuildSnapCandidates();
    updatePropertiesPanel();
}
/** Gọi trước khi mở file: nếu đang có nội dung thì hỏi, đồng ý thì đặt lại. Trả về false nếu người dùng huỷ. */
function appConfirmReplace(filename) {
    if (!appHasContent()) { appResetDocument(); return true; } // chưa có gì tự tạo: khỏi hỏi, nhưng vẫn dọn layer/bản vẽ nhập của file trước
    const ok = confirm(`Mở "${filename}" sẽ thay thế toàn bộ bản vẽ hiện tại (đối tượng đã vẽ, Corridor, Surface, mạng lưới cấp thoát nước).\n\nHãy lưu DXF/DWG trước nếu cần giữ lại (Ctrl+S).\n\nTiếp tục mở?`);
    if (ok) appResetDocument();
    return ok;
}
