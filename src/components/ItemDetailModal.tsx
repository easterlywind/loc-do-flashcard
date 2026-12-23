import { useState, FormEvent } from 'react';
import { ItemStatus, SortItem } from '../types';

interface ItemDetailModalProps {
  item: SortItem;
  onClose: () => void;
  onChangeStatus: (id: string, status: ItemStatus) => void;
  onAddComment: (id: string, text: string) => void;
  onDelete: (id: string) => void;
}

export function ItemDetailModal({
  item,
  onClose,
  onChangeStatus,
  onAddComment,
  onDelete,
}: ItemDetailModalProps) {
  const [commentText, setCommentText] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const text = commentText.trim();
    if (!text) return;
    onAddComment(item.id, text);
    setCommentText('');
  };

  const comments =
    item.comments && item.comments.length > 0
      ? item.comments
      : item.comment
        ? [
            {
              id: 'legacy',
              author: item.author,
              text: item.comment,
              createdAt: item.updatedAt,
            },
          ]
        : [];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-head">
          <div>
            <h2 className="modal-title" id="detail-modal-title">
              {item.name}
            </h2>
            <p className="modal-help">Đăng bởi {item.author}</p>
          </div>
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

        <div className="detail-img-wrap">
          <img className="detail-img" src={item.img} alt={item.name} />
        </div>

        <div className="modal-section">
          <span className="modal-label">Phân loại lại</span>
          <div className="status-switch">
            <button
              type="button"
              className={`group-tab${item.status === 'need' ? ' is-active' : ''}`}
              onClick={() => onChangeStatus(item.id, 'need')}
              style={{ justifyContent: 'center' }}
            >
              <span className="dot dot-need" />
              Cần
            </button>
            <button
              type="button"
              className={`group-tab${item.status === 'skip' ? ' is-active' : ''}`}
              onClick={() => onChangeStatus(item.id, 'skip')}
              style={{ justifyContent: 'center' }}
            >
              <span className="dot dot-skip" />
              Không cần
            </button>
            <button
              type="button"
              className={`group-tab${item.status === 'unsure' ? ' is-active' : ''}`}
              onClick={() => onChangeStatus(item.id, 'unsure')}
              style={{ justifyContent: 'center' }}
            >
              <span className="dot dot-unsure" />
              Chưa rõ
            </button>
          </div>
        </div>

        <div className="modal-section">
          <span className="modal-label">Bình luận ({comments.length})</span>
          {comments.length > 0 ? (
            <ul className="detail-comments">
              {comments.map((c) => (
                <li key={c.id} className="detail-comment-item">
                  <div className="detail-comment-author">{c.author}</div>
                  <div>{c.text}</div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="modal-help">Chưa có ghi chú nào cho món đồ này.</p>
          )}
          <form className="comment-form" onSubmit={handleSubmit}>
            <input
              type="text"
              className="comment-input"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Thêm ý kiến hoặc câu hỏi..."
            />
            <button type="submit" className="btn-pill btn-black">
              Gửi
            </button>
          </form>
        </div>

        <div className="modal-section">
          <div className="modal-actions-end">
            <button
              type="button"
              className="btn-link-muted"
              onClick={() => {
                onDelete(item.id);
                onClose();
              }}
            >
              Xóa món đồ
            </button>
            <button
              type="button"
              className="btn-pill btn-outline"
              onClick={() => {
                onChangeStatus(item.id, 'pending');
                onClose();
              }}
            >
              Đưa lại thẻ phân loại
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
