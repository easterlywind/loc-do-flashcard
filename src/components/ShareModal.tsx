import { useRef, useState, ChangeEvent } from 'react';
import { SyncState } from '../types';

interface ShareModalProps {
  boardId: string;
  authorName: string;
  syncState: SyncState;
  onClose: () => void;
  onChangeBoardId: (nextBoardId: string) => void;
  onChangeAuthorName: (name: string) => void;
  onCopyShareLink: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onNotify: (msg: string) => void;
}

export function ShareModal({
  boardId,
  authorName,
  syncState,
  onClose,
  onChangeBoardId,
  onChangeAuthorName,
  onCopyShareLink,
  onExportJson,
  onImportJson,
  onNotify,
}: ShareModalProps) {
  const [boardDraft, setBoardDraft] = useState(boardId);
  const [nameDraft, setNameDraft] = useState(authorName);
  const importInputRef = useRef<HTMLInputElement>(null);

  const shareUrl = (() => {
    const url = new URL(window.location.href);
    url.searchParams.set('board', boardId);
    return url.toString();
  })();

  const handleSaveBoard = () => {
    const clean = boardDraft
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    if (!clean) {
      onNotify('Mã bảng chỉ gồm chữ không dấu, số, dấu gạch');
      return;
    }
    setBoardDraft(clean);
    onChangeBoardId(clean);
  };

  const handleSaveName = () => {
    const clean = nameDraft.trim() || 'Bạn';
    setNameDraft(clean);
    onChangeAuthorName(clean);
    onNotify('Đã lưu tên hiển thị: ' + clean);
  };

  const handleImportChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportJson(file);
    }
    e.target.value = '';
  };

  const syncLabel =
    syncState === 'synced'
      ? 'Đang đồng bộ trực tiếp qua máy chủ (không cần Firebase)'
      : syncState === 'connecting'
        ? 'Đang kiểm tra kết nối máy chủ...'
        : 'Đang lưu trên máy này (chưa có máy chủ backend)';

  const syncDotClass =
    syncState === 'synced' ? 'dot dot-need' : 'dot dot-unsure';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-head">
          <h2 className="modal-title" id="share-modal-title">
            Chia sẻ link
          </h2>
          <button
            type="button"
            className="comment-close"
            aria-label="Đóng"
            onClick={onClose}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Share URL */}
        <div className="modal-section">
          <label className="modal-label" htmlFor="share-url-input">
            Gửi link này cho người khác cùng xem &amp; tải ảnh lên
          </label>
          <div className="modal-row">
            <input
              id="share-url-input"
              type="text"
              className="modal-input"
              value={shareUrl}
              readOnly
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              type="button"
              className="btn-pill btn-yellow"
              onClick={onCopyShareLink}
            >
              Sao chép
            </button>
          </div>
          <div className="modal-row">
            <input
              type="text"
              className="modal-input"
              value={boardDraft}
              onChange={(e) => setBoardDraft(e.target.value)}
              placeholder="Ví dụ: don-nha-tet"
              aria-label="Mã bảng"
            />
            <button
              type="button"
              className="btn-pill btn-outline"
              onClick={handleSaveBoard}
            >
              Đổi mã bảng
            </button>
          </div>
        </div>

        {/* Display Name */}
        <div className="modal-section">
          <label className="modal-label" htmlFor="author-name-input">
            Tên của bạn khi đăng ảnh / bình luận
          </label>
          <div className="modal-row">
            <input
              id="author-name-input"
              type="text"
              className="modal-input"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Ví dụ: Minh, Lan..."
            />
            <button
              type="button"
              className="btn-pill btn-black"
              onClick={handleSaveName}
            >
              Lưu tên
            </button>
          </div>
        </div>

        {/* Sync Status */}
        <div className="modal-section">
          <span className="sync-badge">
            <span className={syncDotClass} />
            {syncLabel}
          </span>
          <p className="modal-help">
            {syncState === 'synced'
              ? 'Mọi người mở cùng link này sẽ tự động thấy ảnh mới, trạng thái phân loại và bình luận ngay lập tức.'
              : 'Ở chế độ web tĩnh (không chạy server.mjs), dữ liệu chỉ lưu trên từng trình duyệt. Chạy npm start hoặc deploy kèm Dockerfile để đồng bộ chung mà không cần Firebase.'}
          </p>
        </div>

        {/* Backup JSON */}
        <div className="modal-section">
          <span className="modal-label">Sao lưu / nhập nhanh bằng tệp JSON</span>
          <div className="modal-actions-end">
            <button
              type="button"
              className="btn-pill btn-outline"
              onClick={onExportJson}
            >
              Xuất file JSON
            </button>
            <button
              type="button"
              className="btn-pill btn-outline"
              onClick={() => importInputRef.current?.click()}
            >
              Nhập file JSON
            </button>
            <input
              ref={importInputRef}
              type="file"
              className="upload-file-input"
              accept="application/json"
              onChange={handleImportChange}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
