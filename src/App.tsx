import {
  useEffect,
  useRef,
  useState,
  PointerEvent as ReactPointerEvent,
  DragEvent as ReactDragEvent,
  FormEvent,
} from 'react';
import { ItemComment, ItemStatus, SortItem, SyncState } from './types';
import { loadLocalItems, saveLocalItems } from './lib/localStore';
import {
  apiAddItems,
  apiDeleteItem,
  apiImportBoard,
  apiPatchItem,
  apiResetBoard,
  detectServerApi,
  fetchBoardItems,
  subscribeBoardEvents,
} from './lib/apiStore';
import { compressImageFile } from './lib/imageUtils';
import { ShareModal } from './components/ShareModal';
import { ItemDetailModal } from './components/ItemDetailModal';

const AUTHOR_KEY = 'locdo_author_name_v1';
const DEFAULT_BOARD_ID = 'mac-dinh';

type GroupTab = 'need' | 'skip' | 'unsure';

function getInitialBoardId(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('board')?.trim();
    if (raw) {
      const clean = raw
        .toLowerCase()
        .replace(/[^a-z0-9-_]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
      if (clean) return clean;
    }
  } catch {
    // Ignore URL errors
  }
  return DEFAULT_BOARD_ID;
}

function getInitialAuthor(): string {
  try {
    const saved = localStorage.getItem(AUTHOR_KEY)?.trim();
    if (saved) return saved;
  } catch {
    // Ignore storage errors
  }
  return 'Bạn';
}

export default function App() {
  const [boardId, setBoardId] = useState<string>(getInitialBoardId);
  const [authorName, setAuthorName] = useState<string>(getInitialAuthor);
  const [items, setItems] = useState<SortItem[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>('connecting');

  const [activeGroup, setActiveGroup] = useState<GroupTab>('need');
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [uploadName, setUploadName] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const [shareOpen, setShareOpen] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const [toastMsg, setToastMsg] = useState('');
  const [toastVisible, setToastVisible] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  // Pointer drag state for active flashcard
  const activeCardRef = useRef<HTMLElement | null>(null);
  const commentInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    dx: 0,
    dy: 0,
  });
  const [stamp, setStamp] = useState<'none' | 'need' | 'skip' | 'unsure'>('none');
  const [isAnimatingOut, setIsAnimatingOut] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setToastVisible(true);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastVisible(false);
    }, 2400);
  };

  const handleChangeBoardId = (nextBoardId: string) => {
    setBoardId(nextBoardId);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('board', nextBoardId);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history errors
    }
    showToast('Đã chuyển sang bảng: ' + nextBoardId);
  };

  const handleChangeAuthorName = (name: string) => {
    setAuthorName(name);
    try {
      localStorage.setItem(AUTHOR_KEY, name);
    } catch {
      // Ignore storage errors
    }
  };

  // Tự động dùng server API (đồng bộ trực tiếp qua SSE, không cần Firebase),
  // fallback sang IndexedDB nếu host chỉ là web tĩnh không có backend.
  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    const init = async () => {
      setSyncState('connecting');
      const hasServer = await detectServerApi();
      if (cancelled) return;

      if (hasServer) {
        try {
          const remoteItems = await fetchBoardItems(boardId);
          if (cancelled) return;
          setItems(remoteItems);
          setIsLoaded(true);
          setSyncState('synced');
          unsubscribe = subscribeBoardEvents(boardId, (nextItems) => {
            if (!cancelled) setItems(nextItems);
          });
          return;
        } catch {
          // Fallback to local storage below
        }
      }

      const local = await loadLocalItems(boardId);
      if (!cancelled) {
        setItems(local);
        setIsLoaded(true);
        setSyncState('local');
      }
    };

    void init();

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, [boardId]);

  const pendingItems = items.filter((i) => i.status === 'pending');
  const current = pendingItems[0] ?? null;
  const needList = items.filter((i) => i.status === 'need');
  const skipList = items.filter((i) => i.status === 'skip');
  const unsureList = items.filter((i) => i.status === 'unsure');
  const visibleList =
    activeGroup === 'need'
      ? needList
      : activeGroup === 'skip'
        ? skipList
        : unsureList;

  const total = items.length;
  const done = total - pendingItems.length;
  const pct = total ? Math.round((done / total) * 100) : 0;

  const selectedItem = selectedItemId
    ? items.find((i) => i.id === selectedItemId) ?? null
    : null;

  const applyPatchItem = async (itemId: string, patch: Partial<SortItem>) => {
    const now = Date.now();
    setItems((prev) => {
      const next = prev.map((i) =>
        i.id === itemId ? { ...i, ...patch, updatedAt: now } : i
      );
      if (syncState !== 'synced') {
        void saveLocalItems(boardId, next);
      }
      return next;
    });

    if (syncState === 'synced') {
      try {
        const updated = await apiPatchItem(boardId, itemId, patch);
        setItems(updated);
      } catch {
        showToast('Chưa lưu được lên máy chủ, thử lại sau');
      }
    }
  };

  const classifyCurrent = (status: GroupTab, commentText?: string) => {
    if (!current || isAnimatingOut) return;
    setIsAnimatingOut(true);

    const cardEl = activeCardRef.current;
    const dirX = status === 'need' ? 420 : status === 'skip' ? -420 : 0;
    const dirY = status === 'unsure' ? -260 : 40;
    const rot = status === 'need' ? 14 : status === 'skip' ? -14 : 0;

    if (cardEl) {
      cardEl.classList.remove('is-dragging');
      cardEl.style.transform = `translate(${dirX}px, ${dirY}px) rotate(${rot}deg)`;
      cardEl.style.opacity = '0';
    }

    const targetId = current.id;
    const cleanComment = commentText?.trim() || '';
    const existingComments = Array.isArray(current.comments) ? current.comments : [];
    const nextComments: ItemComment[] = cleanComment
      ? [
          ...existingComments,
          {
            id: `c-${Date.now()}`,
            author: authorName,
            text: cleanComment,
            createdAt: Date.now(),
          },
        ]
      : existingComments;

    window.setTimeout(() => {
      void applyPatchItem(targetId, {
        status,
        comment: cleanComment || current.comment,
        comments: nextComments,
      });
      setStamp('none');
      setCommentOpen(false);
      setCommentDraft('');
      setActiveGroup(status);
      if (cardEl) {
        cardEl.style.transform = '';
        cardEl.style.opacity = '1';
      }
      setIsAnimatingOut(false);
    }, 210);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (shareOpen || selectedItemId) {
        if (e.key === 'Escape') {
          setShareOpen(false);
          setSelectedItemId(null);
        }
        return;
      }
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') classifyCurrent('need');
      if (e.key === 'ArrowLeft') classifyCurrent('skip');
      if (e.key === 'ArrowUp' && current) {
        setCommentOpen(true);
        window.setTimeout(() => commentInputRef.current?.focus(), 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Pointer Swipe handlers
  const handlePointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (!current || isAnimatingOut) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      dy: 0,
    };
    e.currentTarget.classList.add('is-dragging');
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    dragRef.current.dx = dx;
    dragRef.current.dy = dy;

    const rot = dx * 0.04;
    e.currentTarget.style.transform = `translate(${dx}px, ${dy}px) rotate(${rot}deg)`;

    if (dx > 55) setStamp('need');
    else if (dx < -55) setStamp('skip');
    else if (dy < -65) setStamp('unsure');
    else setStamp('none');
  };

  const finishDrag = (el: HTMLElement) => {
    if (!dragRef.current.active) return;
    const { dx, dy } = dragRef.current;
    dragRef.current.active = false;
    el.classList.remove('is-dragging');

    if (dx > 100) {
      classifyCurrent('need');
    } else if (dx < -100) {
      classifyCurrent('skip');
    } else if (dy < -95) {
      el.style.transform = '';
      setStamp('none');
      setCommentOpen(true);
      window.setTimeout(() => commentInputRef.current?.focus(), 0);
    } else {
      el.style.transform = '';
      setStamp('none');
    }
  };

  const handleCommentSubmit = (e: FormEvent) => {
    e.preventDefault();
    classifyCurrent('unsure', commentDraft.trim() || 'Cần hỏi thêm');
  };

  const handleResetDeck = async () => {
    if (syncState === 'synced') {
      try {
        const updated = await apiResetBoard(boardId);
        setItems(updated);
      } catch {
        showToast('Chưa đặt lại được, thử lại sau');
        return;
      }
    } else {
      const now = Date.now();
      setItems((prev) => {
        const next = prev.map((i) => ({
          ...i,
          status: 'pending' as ItemStatus,
          updatedAt: now,
        }));
        void saveLocalItems(boardId, next);
        return next;
      });
    }
    showToast('Đã đưa toàn bộ đồ về thẻ phân loại');
  };

  const handleUndoItem = (item: SortItem) => {
    void applyPatchItem(item.id, { status: 'pending' });
    showToast(`Đã đưa "${item.name}" về thẻ phân loại`);
  };

  const handleAddComment = (itemId: string, text: string) => {
    const target = items.find((i) => i.id === itemId);
    if (!target) return;
    const existing = Array.isArray(target.comments) ? target.comments : [];
    const nextComments: ItemComment[] = [
      ...existing,
      {
        id: `c-${Date.now()}`,
        author: authorName,
        text,
        createdAt: Date.now(),
      },
    ];
    void applyPatchItem(itemId, {
      comment: text,
      comments: nextComments,
    });
    showToast('Đã thêm bình luận');
  };

  const handleDeleteItem = async (itemId: string) => {
    if (syncState === 'synced') {
      try {
        const updated = await apiDeleteItem(boardId, itemId);
        setItems(updated);
      } catch {
        showToast('Không thể xóa trên máy chủ');
        return;
      }
    } else {
      setItems((prev) => {
        const next = prev.filter((i) => i.id !== itemId);
        void saveLocalItems(boardId, next);
        return next;
      });
    }
    showToast('Đã xóa món đồ');
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList) return;
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;

    setIsUploading(true);
    const customName = uploadName.trim();
    const baseTime = Date.now();

    try {
      const newItems: SortItem[] = [];
      for (let idx = 0; idx < files.length; idx += 1) {
        const file = files[idx];
        const compressed = await compressImageFile(file);
        const fallbackName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
        const name = customName && idx === 0 ? customName : fallbackName || 'Đồ vật mới';
        newItems.push({
          id: `item-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          name,
          author: authorName,
          img: compressed,
          status: 'pending',
          comment: '',
          comments: [],
          createdAt: baseTime + (files.length - idx),
          updatedAt: baseTime + (files.length - idx),
        });
      }

      if (syncState === 'synced') {
        const updated = await apiAddItems(boardId, newItems);
        setItems(updated);
      } else {
        setItems((prev) => {
          const next = [...newItems, ...prev];
          void saveLocalItems(boardId, next);
          return next;
        });
      }

      setUploadName('');
      if (uploadInputRef.current) uploadInputRef.current.value = '';
      showToast(`Đã thêm ${newItems.length} món đồ mới vào thẻ`);
    } catch {
      showToast('Tải ảnh lên thất bại, hãy thử lại với ảnh nhỏ hơn');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDrop = (e: ReactDragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    void handleFiles(e.dataTransfer.files);
  };

  const handleCopyShareLink = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('board', boardId);
    const shareUrl = url.toString();

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(shareUrl)
        .then(() => showToast('Đã sao chép đường link chia sẻ'))
        .catch(() => showToast('Link chia sẻ: ' + shareUrl));
    } else {
      showToast('Link chia sẻ: ' + shareUrl);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(items, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `loc-do-${boardId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã xuất tệp sao lưu JSON');
  };

  const handleImportJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed)) throw new Error('Invalid JSON');
        const cleaned: SortItem[] = parsed.map((raw, idx) => ({
          id: raw.id || `imp-${Date.now()}-${idx}`,
          name: raw.name || 'Đồ vật',
          author: raw.author || authorName,
          img: raw.img || '',
          status: (['pending', 'need', 'skip', 'unsure'].includes(raw.status)
            ? raw.status
            : 'pending') as ItemStatus,
          comment: raw.comment || '',
          comments: Array.isArray(raw.comments) ? raw.comments : [],
          createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now() - idx,
          updatedAt: Date.now(),
        }));
        if (syncState === 'synced') {
          const updated = await apiImportBoard(boardId, cleaned);
          setItems(updated);
        } else {
          setItems(cleaned);
          void saveLocalItems(boardId, cleaned);
        }
        showToast(`Đã nhập ${cleaned.length} món đồ`);
      } catch {
        showToast('Tệp JSON không hợp lệ');
      }
    };
    reader.readAsText(file);
  };

  const isEmptyDeck = isLoaded && !current;

  return (
    <>
      <header className="topbar">
        <a
          href="#"
          className="brand"
          aria-label="Lọc Đồ"
          onClick={(e) => e.preventDefault()}
        >
          <span className="brand-mark">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="4" y="4" width="16" height="16" rx="3" />
              <polyline points="9 12 11 14 15 10" />
            </svg>
          </span>
          <span className="brand-name">Lọc Đồ</span>
        </a>

        <div className="topbar-right">
          <div className="progress-wrap" aria-live="polite">
            <div className="progress-text">
              {done} / {total} <span>đã phân loại</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>

          <button
            type="button"
            className="btn-pill btn-yellow"
            onClick={() => setShareOpen(true)}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
            </svg>
            Chia sẻ link
          </button>
        </div>
      </header>

      <main className="workspace">
        {/* Left: Flashcard Swipe Area */}
        <section className="deck-column" aria-label="Phân loại đồ đạc">
          <div className="deck-header">
            <h1 className="deck-title">Phân loại đồ</h1>
            <span className="deck-hint">Vuốt trái / phải hoặc chọn nút</span>
          </div>

          <div className={`deck-stage${isEmptyDeck ? ' is-empty' : ''}`}>
            <div className="deck-back deck-back-2" aria-hidden="true" />
            <div className="deck-back deck-back-1" aria-hidden="true" />

            {current && (
              <article
                key={current.id}
                ref={activeCardRef}
                className="flashcard"
                aria-label="Thẻ đồ vật hiện tại"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={(e) => finishDrag(e.currentTarget)}
                onPointerCancel={(e) => finishDrag(e.currentTarget)}
              >
                <img className="flashcard-img" src={current.img} alt={current.name} />
                <div className="flashcard-scrim" />
                <span
                  className={`swipe-stamp stamp-need${stamp === 'need' ? ' is-visible' : ''}`}
                >
                  Cần
                </span>
                <span
                  className={`swipe-stamp stamp-skip${stamp === 'skip' ? ' is-visible' : ''}`}
                >
                  Không cần
                </span>
                <span
                  className={`swipe-stamp stamp-unsure${stamp === 'unsure' ? ' is-visible' : ''}`}
                >
                  Chưa rõ
                </span>
                <div className="flashcard-content">
                  <h2 className="flashcard-name">{current.name}</h2>
                  <p className="flashcard-meta">
                    {current.comment
                      ? `Ghi chú: ${current.comment}`
                      : `Đăng bởi ${current.author}`}
                  </p>
                </div>
              </article>
            )}

            {isEmptyDeck && (
              <div className="deck-empty">
                <h2>{items.length === 0 ? 'Chưa có món đồ nào' : 'Đã phân loại xong'}</h2>
                <p>
                  {items.length === 0
                    ? 'Tải hình ảnh đồ vật ở khung bên cạnh để bắt đầu vuốt phân loại.'
                    : 'Toàn bộ đồ đã được xếp nhóm. Tải thêm ảnh mới hoặc chọn lại từ danh sách bên cạnh.'}
                </p>
                {items.length > 0 && (
                  <button
                    type="button"
                    className="btn-pill btn-black"
                    onClick={() => void handleResetDeck()}
                  >
                    Xem lại từ đầu
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="action-bar">
            <button
              type="button"
              className="action-btn action-skip"
              disabled={!current}
              onClick={() => classifyCurrent('skip')}
            >
              <svg
                width="16"
                height="16"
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
              Không cần
            </button>

            <button
              type="button"
              className="action-btn action-unsure"
              disabled={!current}
              onClick={() => {
                if (!current) return;
                setCommentOpen((prev) => {
                  const next = !prev;
                  if (next) window.setTimeout(() => commentInputRef.current?.focus(), 0);
                  return next;
                });
              }}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              Chưa rõ &amp; bình luận
            </button>

            <button
              type="button"
              className="action-btn action-need"
              disabled={!current}
              onClick={() => classifyCurrent('need')}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
              Cần
            </button>
          </div>

          {commentOpen && current && (
            <div className="comment-panel">
              <div className="comment-panel-head">
                <span className="comment-panel-title">Ghi chú cho món này</span>
                <button
                  type="button"
                  className="comment-close"
                  aria-label="Đóng"
                  onClick={() => setCommentOpen(false)}
                >
                  <svg
                    width="16"
                    height="16"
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
              <form className="comment-form" onSubmit={handleCommentSubmit}>
                <input
                  ref={commentInputRef}
                  type="text"
                  className="comment-input"
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  placeholder="Ví dụ: Để hỏi lại mẹ xem có giữ không..."
                  autoComplete="off"
                />
                <button type="submit" className="btn-pill btn-black">
                  Lưu
                </button>
              </form>
            </div>
          )}
        </section>

        {/* Right: Upload + Grouped Sorted Items */}
        <aside className="side-column">
          <section
            className={`upload-box${isDragOver ? ' is-dragover' : ''}`}
            aria-label="Tải ảnh đồ vật lên"
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
          >
            <div className="upload-top">
              <div className="upload-label">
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
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
                <span>Tải ảnh đồ vật lên</span>
              </div>
            </div>
            <div className="upload-controls">
              <input
                type="text"
                className="upload-name-input"
                value={uploadName}
                onChange={(e) => setUploadName(e.target.value)}
                placeholder="Tên món đồ (không bắt buộc)"
              />
              <button
                type="button"
                className="btn-pill btn-black"
                disabled={isUploading}
                onClick={() => uploadInputRef.current?.click()}
              >
                {isUploading ? 'Đang xử lý...' : 'Chọn ảnh'}
              </button>
              <input
                ref={uploadInputRef}
                type="file"
                className="upload-file-input"
                accept="image/*"
                multiple
                onChange={(e) => void handleFiles(e.target.files)}
              />
            </div>
          </section>

          <section className="groups-section" aria-label="Danh sách đồ đã phân loại">
            <div className="groups-tabs" role="tablist">
              <button
                type="button"
                className={`group-tab${activeGroup === 'need' ? ' is-active' : ''}`}
                role="tab"
                aria-selected={activeGroup === 'need'}
                onClick={() => setActiveGroup('need')}
              >
                <span className="dot dot-need" />
                Cần <span className="tab-count">{needList.length}</span>
              </button>
              <button
                type="button"
                className={`group-tab${activeGroup === 'skip' ? ' is-active' : ''}`}
                role="tab"
                aria-selected={activeGroup === 'skip'}
                onClick={() => setActiveGroup('skip')}
              >
                <span className="dot dot-skip" />
                Không cần <span className="tab-count">{skipList.length}</span>
              </button>
              <button
                type="button"
                className={`group-tab${activeGroup === 'unsure' ? ' is-active' : ''}`}
                role="tab"
                aria-selected={activeGroup === 'unsure'}
                onClick={() => setActiveGroup('unsure')}
              >
                <span className="dot dot-unsure" />
                Chưa rõ <span className="tab-count">{unsureList.length}</span>
              </button>
            </div>

            <ul className="sorted-list">
              {visibleList.length === 0 ? (
                <li className="sorted-empty">Chưa có món đồ nào trong nhóm này.</li>
              ) : (
                visibleList.map((item) => (
                  <li
                    key={item.id}
                    className="sorted-row"
                    onClick={() => setSelectedItemId(item.id)}
                  >
                    <img className="sorted-thumb" src={item.img} alt={item.name} />
                    <div className="sorted-info">
                      <div className="sorted-name">{item.name}</div>
                      {item.comment && (
                        <div className="sorted-comment">{item.comment}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      className="sorted-undo"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleUndoItem(item);
                      }}
                    >
                      Đưa lại
                    </button>
                  </li>
                ))
              )}
            </ul>
          </section>
        </aside>
      </main>

      {shareOpen && (
        <ShareModal
          boardId={boardId}
          authorName={authorName}
          syncState={syncState}
          onClose={() => setShareOpen(false)}
          onChangeBoardId={handleChangeBoardId}
          onChangeAuthorName={handleChangeAuthorName}
          onCopyShareLink={handleCopyShareLink}
          onExportJson={handleExportJson}
          onImportJson={handleImportJson}
          onNotify={showToast}
        />
      )}

      {selectedItem && (
        <ItemDetailModal
          item={selectedItem}
          onClose={() => setSelectedItemId(null)}
          onChangeStatus={(id, status) => void applyPatchItem(id, { status })}
          onAddComment={handleAddComment}
          onDelete={(id) => void handleDeleteItem(id)}
        />
      )}

      <div
        className={`toast${toastVisible ? ' is-visible' : ''}`}
        role="status"
        aria-live="polite"
      >
        {toastMsg}
      </div>
    </>
  );
}
