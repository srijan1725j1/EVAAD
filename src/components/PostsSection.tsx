import React, { useState, useRef } from 'react';
import { SocialPost, PostComment, Author, Debate } from '../types';
import {
  MessageCircle,
  Heart,
  Share2,
  Check,
  Scale,
  Image as ImageIcon,
  Video,
  Send,
  X,
  Trash2,
  Eye,
  Quote,
  ArrowLeft,
  Flag,
  ThumbsUp,
  ThumbsDown,
  Reply,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { formatCompactNumber, formatRelativeTime } from '../utils/format';
import { TranslatedTextBlock } from './TranslatedTextBlock';
import { copyToClipboard, getShareUrl } from '../utils/clipboard';
import { AdPreferences, getVariableAdPlacements } from '../utils/adPersonalization';
import { AdUnitCard } from './AdUnitCard';

interface PostsSectionProps {
  posts: SocialPost[];
  comments: PostComment[];
  debates: Debate[];
  currentAuthor: Author;
  userPostLikes: Record<string, boolean>;
  userCommentLikes: Record<string, boolean>;
  reportedItems?: Record<string, boolean>;
  selectedPostId: string | null;
  adPreferences?: AdPreferences;
  onSelectPostId: (postId: string | null) => void;
  onCreatePost: (post: SocialPost) => void;
  onTogglePostLike: (postId: string) => void;
  onAddComment: (postId: string, content: string) => void;
  onToggleCommentLike: (commentId: string) => void;
  onStartDebateFromPost: (post: SocialPost) => void;
  onOpenDebate?: (debate: Debate) => void;
  onOpenProfileSettings?: () => void;
  onReportPost?: (post: SocialPost) => void;
  onReportPostComment?: (comment: PostComment) => void;
  onDeletePost?: (postId: string) => void;
  onDeletePostComment?: (commentId: string) => void;
  onOpenAdSettings?: () => void;
  isAdmin?: boolean;
}

const POST_TAGS = ['INDIA', 'POLITICS', 'SPORTS', 'TECH', 'WORK', 'CULTURE', 'EDUCATION'];

function getYouTubeEmbedUrl(url: string): string | null {
  try {
    const match = url.match(
      /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
    );
    return match ? `https://www.youtube.com/embed/${match[1]}` : null;
  } catch {
    return null;
  }
}

export const PostsSection: React.FC<PostsSectionProps> = ({
  posts,
  comments,
  debates,
  currentAuthor,
  userPostLikes,
  userCommentLikes,
  reportedItems = {},
  selectedPostId,
  adPreferences,
  onSelectPostId,
  onCreatePost,
  onTogglePostLike,
  onAddComment,
  onToggleCommentLike,
  onStartDebateFromPost,
  onOpenDebate,
  onOpenProfileSettings,
  onReportPost,
  onReportPostComment,
  onDeletePost,
  onDeletePostComment,
  onOpenAdSettings,
  isAdmin = false,
}) => {
  const { isDark } = useTheme();

  // Composer State
  const [content, setContent] = useState('');
  const [speakerTitle, setSpeakerTitle] = useState('');
  const [showSpeakerInput, setShowSpeakerInput] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [showVideoInput, setShowVideoInput] = useState(false);
  const [selectedTag, setSelectedTag] = useState('INDIA');
  const [composerError, setComposerError] = useState('');

  // Comment Input State (keyed by postId)
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [copiedPostId, setCopiedPostId] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoFileInputRef = useRef<HTMLInputElement>(null);
  const fullScreenCommentInputRef = useRef<HTMLInputElement>(null);

  const handleOpenPostForReply = (postId: string, replyHandle?: string) => {
    if (replyHandle) {
      const cleanHandle = replyHandle.startsWith('@') ? replyHandle : `@${replyHandle}`;
      setCommentInputs((prev) => {
        const current = prev[postId] || '';
        if (current.startsWith(cleanHandle)) return prev;
        return { ...prev, [postId]: `${cleanHandle} ${current}`.trimStart() + ' ' };
      });
    }
    onSelectPostId(postId);
    setTimeout(() => {
      fullScreenCommentInputRef.current?.focus();
    }, 80);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setComposerError('Image is too large (max 8MB).');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      const rawDataUrl = reader.result as string;
      const img = new window.Image();
      img.onload = () => {
        const maxWidth = 900;
        const maxHeight = 900;
        let width = img.width;
        let height = img.height;
        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          setImageUrl(canvas.toDataURL('image/jpeg', 0.78));
        } else {
          setImageUrl(rawDataUrl);
        }
        setComposerError('');
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleVideoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 700 * 1024) {
      setComposerError('Uploaded video clip must be under 700KB, or paste a direct video / YouTube URL.');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      setVideoUrl(reader.result as string);
      setComposerError('');
    };
    reader.readAsDataURL(file);
  };

  const handlePublishPost = (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() && !imageUrl && !videoUrl) {
      setComposerError('Write something or attach an image/video to post.');
      return;
    }

    const newPost: SocialPost = {
      id: `post_${Date.now()}`,
      author: currentAuthor,
      speakerTitle: speakerTitle.trim() || undefined,
      content: content.trim(),
      imageUrl: imageUrl.trim() || undefined,
      videoUrl: videoUrl.trim() || undefined,
      tags: [selectedTag, 'INDIA'].filter((v, i, a) => a.indexOf(v) === i),
      likes: 1,
      commentsCount: 0,
      views: 1,
      debatesCreatedCount: 0,
      createdAt: new Date().toISOString(),
    };

    onCreatePost(newPost);
    setContent('');
    setSpeakerTitle('');
    setShowSpeakerInput(false);
    setImageUrl('');
    setVideoUrl('');
    setShowVideoInput(false);
    setComposerError('');
  };

  const handleSharePost = async (e: React.MouseEvent, postId: string) => {
    e.stopPropagation();
    const url = getShareUrl(postId);
    const ok = await copyToClipboard(url);
    if (ok) {
      setCopiedPostId(postId);
      setTimeout(() => setCopiedPostId(null), 2000);
    }
  };

  const submitComment = (postId: string) => {
    const text = (commentInputs[postId] || '').trim();
    if (!text) return;
    onAddComment(postId, text);
    setCommentInputs((prev) => ({ ...prev, [postId]: '' }));
    setExpandedComments((prev) => ({ ...prev, [postId]: true }));
  };

  const renderPostMedia = (post: SocialPost) => {
    const ytEmbed = post.videoUrl ? getYouTubeEmbedUrl(post.videoUrl) : null;
    if (!post.videoUrl && !post.imageUrl) return null;

    if (post.videoUrl) {
      return (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`mb-3 rounded-xl overflow-hidden border bg-black relative ${
            isDark ? 'border-[#161f36]' : 'border-slate-200'
          }`}
        >
          {ytEmbed ? (
            <iframe
              src={ytEmbed}
              title="Video player"
              className="w-full aspect-video"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <div className="relative w-full aspect-video max-h-72 bg-black overflow-hidden">
              <video
                src={post.videoUrl}
                poster={post.imageUrl}
                controls
                playsInline
                preload="metadata"
                className="w-full h-full object-cover block"
              />
              <span className="pointer-events-none absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-[10px] font-mono font-bold text-sky-400 border border-white/15 uppercase tracking-wider">
                Video
              </span>
            </div>
          )}
        </div>
      );
    }

    return (
      <div
        className={`mb-3 rounded-xl overflow-hidden border aspect-video max-h-72 ${
          isDark ? 'border-[#161f36] bg-[#03060c]' : 'border-slate-200 bg-slate-50'
        }`}
      >
        <img
          src={post.imageUrl}
          alt="Post media"
          className="w-full h-full object-cover block"
          loading="lazy"
        />
      </div>
    );
  };

  // If a specific post was clicked, open it in Full Screen / Focused view with all options
  const focusedPost = selectedPostId ? posts.find((p) => p.id === selectedPostId) : null;
  const displayPosts = focusedPost ? [focusedPost] : posts;

  return (
    <div className="w-full">
      {/* Full-Screen Focused Single Post Back Header */}
      {focusedPost && (
        <div
          className={`px-3.5 py-2.5 mb-3 rounded-2xl border flex items-center justify-between gap-2 sticky top-14 z-20 backdrop-blur-md ${
            isDark
              ? 'bg-[#070b14]/95 border-[#162036]'
              : 'bg-white/95 border-slate-200 shadow-xs'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onSelectPostId(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
              isDark
                ? 'bg-white/[0.05] border-white/[0.1] text-slate-100 hover:bg-white/[0.1]'
                : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'
            }`}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to All Posts</span>
          </button>
          <span className={`text-xs font-mono ${isDark ? 'text-sky-400' : 'text-sky-600'}`}>
            Full Post &amp; Replies
          </span>
        </div>
      )}

      {/* X-Style Post Composer (Text, Statement Quote, Image, Video) */}
      {!focusedPost && (
        <form
          onSubmit={handlePublishPost}
          className={`mb-3.5 border-y sm:border sm:rounded-2xl px-3 py-2 sm:px-3.5 sm:py-2.5 transition-colors ${
            isDark
              ? 'bg-[#060913]/95 border-[#141928]'
              : 'bg-white border-slate-200 shadow-2xs'
          }`}
        >
          {/* Single-Line Sleek Post Composer Row (No profile icon) */}
          <div className="flex items-center gap-2">
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (content.trim() || imageUrl || videoUrl) {
                    handlePublishPost(e as unknown as React.FormEvent);
                  }
                }
              }}
              rows={1}
              placeholder="Post a statement…"
              className={`flex-1 min-w-0 resize-none bg-transparent text-sm py-1 focus:outline-none leading-tight max-h-24 overflow-y-auto ${
                isDark
                  ? 'text-white placeholder-slate-500'
                  : 'text-slate-900 placeholder-slate-400'
              }`}
            />

            {/* Sleek Inline Action Icons */}
            <div className="flex items-center gap-1 shrink-0">
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                title="Photo"
                aria-label="Photo"
                className={`w-8 h-8 rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer ${
                  imageUrl
                    ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                    : isDark
                    ? 'text-slate-400 hover:text-sky-400 hover:bg-white/[0.04]'
                    : 'text-slate-500 hover:text-sky-600 hover:bg-slate-100'
                }`}
              >
                <ImageIcon className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowVideoInput((v) => !v)}
                title="Video"
                aria-label="Video"
                className={`w-8 h-8 rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer ${
                  showVideoInput || videoUrl
                    ? 'bg-purple-500/15 text-purple-400 border border-purple-500/30'
                    : isDark
                    ? 'text-slate-400 hover:text-purple-400 hover:bg-white/[0.04]'
                    : 'text-slate-500 hover:text-purple-600 hover:bg-slate-100'
                }`}
              >
                <Video className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowSpeakerInput((v) => !v)}
                title="Statement Tag"
                aria-label="Statement Tag"
                className={`w-8 h-8 rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer ${
                  showSpeakerInput || speakerTitle
                    ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                    : isDark
                    ? 'text-slate-400 hover:text-amber-400 hover:bg-white/[0.04]'
                    : 'text-slate-500 hover:text-amber-600 hover:bg-slate-100'
                }`}
              >
                <Quote className="w-4 h-4" />
              </button>

              <select
                value={selectedTag}
                onChange={(e) => setSelectedTag(e.target.value)}
                aria-label="Topic tag"
                className={`h-8 rounded-xl px-1.5 text-[11px] font-mono border focus:outline-none cursor-pointer ${
                  isDark
                    ? 'bg-[#080c17] border-[#141928] text-slate-300'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                {POST_TAGS.map((tag) => (
                  <option key={tag} value={tag}>
                    #{tag}
                  </option>
                ))}
              </select>

              <button
                type="submit"
                title="Post"
                aria-label="Post"
                className="h-8 w-9 rounded-xl bg-sky-500 hover:bg-sky-400 text-white inline-flex items-center justify-center transition-all cursor-pointer shadow-xs active:scale-95 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Optional Speaker / Public Statement Label */}
          {showSpeakerInput && (
            <div className="mt-2 flex items-center gap-2">
              <input
                type="text"
                value={speakerTitle}
                onChange={(e) => setSpeakerTitle(e.target.value)}
                placeholder="Statement context (e.g., Politician Statement)…"
                className={`w-full rounded-lg px-2.5 py-1 text-xs border focus:outline-none ${
                  isDark
                    ? 'bg-[#0b1020] border-amber-500/30 text-amber-200 placeholder-slate-500'
                    : 'bg-amber-50/60 border-amber-200 text-amber-900 placeholder-slate-400'
                }`}
              />
              <button
                type="button"
                onClick={() => {
                  setSpeakerTitle('');
                  setShowSpeakerInput(false);
                }}
                className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Image Preview */}
          {imageUrl && (
            <div className="relative mt-2 rounded-xl overflow-hidden border border-slate-200 dark:border-[#182238] max-h-56">
              <img
                src={imageUrl}
                alt="Upload preview"
                className="w-full h-auto max-h-56 object-cover"
              />
              <button
                type="button"
                onClick={() => setImageUrl('')}
                className="absolute top-2 right-2 p-1.5 rounded-full bg-black/70 text-white hover:bg-rose-600 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Video URL / Upload Input */}
          {showVideoInput && (
            <div className="mt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="url"
                value={videoUrl.startsWith('data:') ? '' : videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="Video URL (.mp4 / YouTube)…"
                className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs border focus:outline-none ${
                  isDark
                    ? 'bg-[#0b1020] border-[#1c2640] text-white placeholder-slate-500'
                    : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                }`}
              />
              <input
                ref={videoFileInputRef}
                type="file"
                accept="video/mp4,video/webm"
                onChange={handleVideoFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => videoFileInputRef.current?.click()}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border cursor-pointer shrink-0 ${
                  isDark
                    ? 'bg-white/[0.05] border-white/[0.1] text-slate-300 hover:text-white'
                    : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Upload
              </button>
              {videoUrl && (
                <button
                  type="button"
                  onClick={() => setVideoUrl('')}
                  className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {composerError && (
            <p className="text-xs text-rose-400 mt-1.5">{composerError}</p>
          )}
        </form>
      )}

      {/* X-Style Posts Feed (Comments Only — No For/Against Bar, with "Start Debate" Reference Action) */}
      <section
        role="feed"
        aria-label="Social Posts Feed"
        className="feed-list evaad-feed-list w-full border-t border-b sm:border sm:rounded-2xl sm:overflow-hidden border-slate-200 dark:border-[#141928] bg-white dark:bg-[#060810]/95"
      >
        {(() => {
          const postAdPlacements = getVariableAdPlacements(
            displayPosts.length,
            'social_posts'
          );
          return displayPosts.map((post, postIdx) => {
            const postComments = comments.filter((c) => c.postId === post.id);
            const isLiked = !!userPostLikes[post.id];
            const isCommentsOpen = !!expandedComments[post.id] || !!focusedPost;
            const linkedDebates = debates.filter(
              (d) => d.referencePost?.postId === post.id
            );
            const adSlotIndex = postAdPlacements.get(postIdx);
            const shouldRenderAdAfter =
              !focusedPost &&
              adPreferences &&
              onOpenAdSettings &&
              adSlotIndex !== undefined;

          return (
            <React.Fragment key={post.id}>
              <article
                onClick={() => {
                  if (!focusedPost) {
                    onSelectPostId(post.id);
                  }
                }}
                className={`feed-item post-item px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-[#141928] transition-colors ${
                  !focusedPost ? 'cursor-pointer' : ''
                } ${isDark ? 'hover:bg-[#080c18]/80' : 'hover:bg-slate-50/70'}`}
              >
              {/* Top Author Row */}
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <div
                    className="w-6 h-6 rounded-full flex items-center justify-center font-bold text-[10px] text-white shrink-0"
                    style={{ backgroundColor: post.author.avatarColor }}
                  >
                    {post.author.initials}
                  </div>

                  <span
                    className={`text-xs sm:text-sm font-bold truncate ${
                      isDark ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {!post.author.name?.startsWith('u/')
                      ? post.author.name
                      : post.author.handle || post.author.name}
                  </span>

                  {!post.author.name?.startsWith('u/') && post.author.handle && (
                    <span className="text-xs font-mono text-sky-400 truncate">
                      {post.author.handle}
                    </span>
                  )}

                  {post.speakerTitle && (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold ${
                        isDark
                          ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      <Quote className="w-2.5 h-2.5" />
                      {post.speakerTitle}
                    </span>
                  )}

                  <span className={isDark ? 'text-slate-600' : 'text-slate-300'}>·</span>
                  <span
                    className={`text-xs font-mono shrink-0 ${
                      isDark ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    {formatRelativeTime(post.createdAt)}
                  </span>
                </div>

                {/* Views + Admin/Author Delete */}
                <div
                  className={`flex items-center gap-2 text-xs font-mono shrink-0 ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  <div className="inline-flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5 opacity-70" />
                    <span>{formatCompactNumber(post.views)}</span>
                  </div>
                  {(isAdmin ||
                    (post.author.uid && currentAuthor.uid && post.author.uid === currentAuthor.uid) ||
                    post.author.handle === currentAuthor.handle) &&
                    onDeletePost && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeletePost(post.id);
                        }}
                        title="Delete post"
                        className="p-1 rounded text-rose-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                </div>
              </div>

              {/* Post Body Text (Clicking anywhere on post opens Full Screen view) */}
              <div
                className={`text-sm sm:text-base leading-relaxed mb-3 ${
                  isDark ? 'text-slate-100' : 'text-slate-800'
                }`}
              >
                <TranslatedTextBlock
                  itemId={`social_post_${post.id}`}
                  originalText={post.content}
                  maxLines={focusedPost ? 999 : 8}
                />
              </div>

              {/* Image or Video Attachment */}
              {renderPostMedia(post)}

              {/* Linked Debates Partition (If someone already started a Debate from this Post) */}
              {linkedDebates.length > 0 && onOpenDebate && (() => {
                const ld = linkedDebates[0];
                const ldTotal = ld.forVotes + ld.againstVotes;
                const ldForPct = ldTotal > 0 ? Math.round((ld.forVotes / ldTotal) * 100) : 50;
                const ldAgainstPct = 100 - ldForPct;
                return (
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDebate(ld);
                    }}
                    className={`mb-2.5 pl-3 py-1 border-l-2 flex flex-col gap-1 cursor-pointer transition-colors ${
                      isDark
                        ? 'border-sky-500/40 hover:border-sky-400 text-slate-200'
                        : 'border-sky-400 hover:border-sky-600 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Scale className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span className="text-xs font-semibold truncate">
                          {ld.title}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono font-semibold text-sky-500 dark:text-sky-400 shrink-0">
                        Join Debate →
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono font-semibold text-[#0284c7] dark:text-[#38bdf8] tabular-nums shrink-0 inline-flex items-center gap-1">
                        <ThumbsUp className="w-3 h-3" />
                        {ldForPct}%
                      </span>
                      <div className={`flex-1 h-1.5 rounded-full overflow-hidden flex ${isDark ? 'bg-[#111827]' : 'bg-slate-200'}`}>
                        <div className="h-full bg-[#0284c7] dark:bg-[#0ea5e9]" style={{ width: `${ldForPct}%` }} />
                        <div className="h-full bg-[#be123c] dark:bg-[#f43f5e]" style={{ width: `${ldAgainstPct}%` }} />
                      </div>
                      <span className="text-[10px] font-mono font-semibold text-[#be123c] dark:text-[#fb7185] tabular-nums shrink-0 inline-flex items-center gap-1">
                        <ThumbsDown className="w-3 h-3" />
                        {ldAgainstPct}%
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Bottom Action Bar: Equal Distance Between Comments, Like, Share, Report & Start Debate */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full flex flex-wrap items-center justify-between gap-2 pt-0.5"
              >
                {/* Comments Toggle Button — ONLY clicking this button in the feed toggles the mini scrollbar */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (focusedPost) {
                      fullScreenCommentInputRef.current?.focus();
                    } else {
                      setExpandedComments((prev) => ({
                        ...prev,
                        [post.id]: !prev[post.id],
                      }));
                    }
                  }}
                  title={
                    focusedPost
                      ? 'Write a comment'
                      : isCommentsOpen
                      ? 'Hide comments mini scrollbar'
                      : 'View comments in mini scrollbar'
                  }
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-xs font-mono transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    isCommentsOpen
                      ? 'text-sky-400 font-bold bg-sky-500/10'
                      : isDark
                      ? 'text-slate-400 hover:text-sky-400 hover:bg-white/[0.04]'
                      : 'text-slate-500 hover:text-sky-600 hover:bg-slate-100'
                  }`}
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>{postComments.length}</span>
                </button>

                {/* Like Button */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePostLike(post.id);
                  }}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-xs font-mono transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    isLiked
                      ? 'text-rose-500 font-bold bg-rose-500/10'
                      : isDark
                      ? 'text-slate-400 hover:text-rose-400 hover:bg-white/[0.04]'
                      : 'text-slate-500 hover:text-rose-600 hover:bg-slate-100'
                  }`}
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${isLiked ? 'fill-rose-500 text-rose-500' : ''}`}
                  />
                  <span>{formatCompactNumber(post.likes)}</span>
                </button>

                {/* Share Button */}
                <button
                  type="button"
                  onClick={(e) => handleSharePost(e, post.id)}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
                    isDark
                      ? 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {copiedPostId === post.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400 text-[11px]">Copied</span>
                    </>
                  ) : (
                    <Share2 className="w-3.5 h-3.5" />
                  )}
                </button>

                {/* Report Post Button */}
                {onReportPost && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onReportPost(post);
                    }}
                    title={
                      reportedItems[post.id]
                        ? 'Reported for moderation'
                        : 'Report post for moderation'
                    }
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
                      reportedItems[post.id]
                        ? 'text-amber-400 bg-amber-500/10'
                        : isDark
                        ? 'text-slate-500 hover:text-rose-400 hover:bg-white/[0.04]'
                        : 'text-slate-400 hover:text-rose-600 hover:bg-slate-100'
                    }`}
                  >
                    <Flag className="w-3.5 h-3.5" />
                    {reportedItems[post.id] && (
                      <span className="text-[10px]">Reported</span>
                    )}
                  </button>
                )}

                {/* USE AS REFERENCE TO START A DEBATE BUTTON */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onStartDebateFromPost(post);
                  }}
                  title="Use this post or statement as a reference to start a 2-sided Debate (Agree vs Disagree)"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold tracking-tight transition-colors cursor-pointer border whitespace-nowrap shrink-0 ${
                    isDark
                      ? 'bg-[#090d18] border-[#182238] text-sky-400 hover:bg-sky-500/10 hover:border-sky-500/40'
                      : 'bg-sky-50/70 border-sky-200 text-sky-700 hover:bg-sky-100'
                  }`}
                >
                  <Scale className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="sm:hidden">Start Debate</span>
                  <span className="hidden sm:inline">Start Debate on This</span>
                </button>
              </div>

              {/* ===============================================================
                  COMMENTS SECTION:
                  - In Feed Mode (!focusedPost): Mini Scrollbar ONLY (no typing box) + Reply buttons that open Full Screen
                  - In Full-Screen Mode (focusedPost): Full Comment Typing Box + All Comments & Options
                 =============================================================== */}
              {isCommentsOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`mt-3 rounded-xl border p-2.5 sm:p-3 ${
                    isDark
                      ? 'bg-[#080e1c]/95 border-[#17233b]'
                      : 'bg-slate-100/90 border-slate-200/90'
                  }`}
                >
                  {/* Full-Screen Mode ONLY: Comment Typing Box at Top of Comments */}
                  {focusedPost && (
                    <div className="flex items-center gap-2 mb-3">
                      <input
                        ref={fullScreenCommentInputRef}
                        type="text"
                        value={commentInputs[post.id] || ''}
                        onChange={(e) =>
                          setCommentInputs((prev) => ({
                            ...prev,
                            [post.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            submitComment(post.id);
                          }
                        }}
                        placeholder="Write a comment or reply…"
                        className={`flex-1 rounded-full px-3.5 py-2 text-xs border focus:outline-none ${
                          isDark
                            ? 'bg-[#0d1527] border-[#1f2f4d] text-white placeholder-slate-500 focus:border-sky-500/60'
                            : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-500'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => submitComment(post.id)}
                        title="Send"
                        aria-label="Send"
                        className="w-8 h-8 rounded-full bg-sky-500 hover:bg-sky-400 text-white cursor-pointer shrink-0 inline-flex items-center justify-center shadow-2xs active:scale-95 transition-transform"
                      >
                        <Send className="w-3.5 h-3.5 translate-x-[0.5px]" />
                      </button>
                    </div>
                  )}

                  {/* Comments List (Mini Scrollbar in Feed Mode; Full List in Full-Screen Mode) */}
                  {postComments.length === 0 ? (
                    <div className="py-2 flex items-center justify-between gap-2">
                      <span
                        className={`text-xs ${
                          isDark ? 'text-slate-500' : 'text-slate-400'
                        }`}
                      >
                        No comments yet.
                      </span>
                      {!focusedPost && (
                        <button
                          type="button"
                          onClick={() => handleOpenPostForReply(post.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-sky-500/15 text-sky-400 hover:bg-sky-500/25 cursor-pointer transition-colors"
                        >
                          <Reply className="w-3 h-3" />
                          <span>Reply</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div
                      className={`${
                        focusedPost
                          ? 'space-y-2'
                          : 'max-h-40 sm:max-h-48 overflow-y-auto pr-1.5 space-y-1.5 custom-comments-scrollbar overscroll-contain'
                      }`}
                    >
                      {postComments.map((comm) => {
                        const commLiked = !!userCommentLikes[comm.id];
                        return (
                          <div
                            key={comm.id}
                            className={`rounded-lg px-2.5 py-1.5 border transition-colors ${
                              isDark
                                ? 'bg-[#0d1527] border-[#1c2b46]'
                                : 'bg-white border-slate-200/90'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-0.5">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <div
                                  className="w-4 h-4 rounded-full flex items-center justify-center font-bold text-[8px] text-white shrink-0"
                                  style={{ backgroundColor: comm.author.avatarColor }}
                                >
                                  {comm.author.initials}
                                </div>
                                <span
                                  className={`text-[11px] font-bold truncate ${
                                    isDark ? 'text-slate-200' : 'text-slate-800'
                                  }`}
                                >
                                  {!comm.author.name?.startsWith('u/')
                                    ? comm.author.name
                                    : comm.author.handle || comm.author.name}
                                </span>
                                {!comm.author.name?.startsWith('u/') && comm.author.handle && (
                                  <span className="text-[10px] font-mono text-sky-400 truncate">
                                    {comm.author.handle}
                                  </span>
                                )}
                                <span className={isDark ? 'text-slate-600' : 'text-slate-300'}>
                                  ·
                                </span>
                                <span
                                  className={`text-[10px] font-mono shrink-0 ${
                                    isDark ? 'text-slate-500' : 'text-slate-400'
                                  }`}
                                >
                                  {formatRelativeTime(comm.createdAt)}
                                </span>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {/* Reply Button inside Mini Scrollbar & Full Screen */}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenPostForReply(
                                      post.id,
                                      comm.author.handle || comm.author.name
                                    )
                                  }
                                  title="Reply to this comment"
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold cursor-pointer transition-colors ${
                                    isDark
                                      ? 'text-sky-400 hover:bg-sky-500/15'
                                      : 'text-sky-600 hover:bg-sky-50'
                                  }`}
                                >
                                  <Reply className="w-2.5 h-2.5" />
                                  <span>Reply</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => onToggleCommentLike(comm.id)}
                                  className={`inline-flex items-center gap-1 text-[10px] font-mono cursor-pointer transition-colors ${
                                    commLiked
                                      ? 'text-rose-400 font-bold'
                                      : isDark
                                      ? 'text-slate-400 hover:text-rose-400'
                                      : 'text-slate-500 hover:text-rose-600'
                                  }`}
                                >
                                  <Heart
                                    className={`w-2.5 h-2.5 ${
                                      commLiked ? 'fill-rose-500 text-rose-500' : ''
                                    }`}
                                  />
                                  <span>{comm.likes}</span>
                                </button>

                                {onReportPostComment && (
                                  <button
                                    type="button"
                                    onClick={() => onReportPostComment(comm)}
                                    title={
                                      reportedItems[comm.id]
                                        ? 'Reported for moderation'
                                        : 'Report comment'
                                    }
                                    className={`p-0.5 rounded text-[10px] font-mono cursor-pointer ${
                                      reportedItems[comm.id]
                                        ? 'text-amber-400'
                                        : isDark
                                        ? 'text-slate-500 hover:text-rose-400'
                                        : 'text-slate-400 hover:text-rose-600'
                                    }`}
                                  >
                                    <Flag className="w-2.5 h-2.5" />
                                  </button>
                                )}

                                {(isAdmin ||
                                  (comm.author.uid &&
                                    currentAuthor.uid &&
                                    comm.author.uid === currentAuthor.uid) ||
                                  comm.author.handle === currentAuthor.handle) &&
                                  onDeletePostComment && (
                                    <button
                                      type="button"
                                      onClick={() => onDeletePostComment(comm.id)}
                                      title="Delete comment"
                                      className="p-0.5 rounded text-[10px] text-rose-400 hover:text-rose-500 cursor-pointer"
                                    >
                                      <Trash2 className="w-2.5 h-2.5" />
                                    </button>
                                  )}
                              </div>
                            </div>

                            <div
                              className={`text-xs leading-relaxed pl-5 ${
                                isDark ? 'text-slate-300' : 'text-slate-700'
                              }`}
                            >
                              <TranslatedTextBlock
                                itemId={`post_comm_${comm.id}`}
                                originalText={comm.content}
                                maxLines={focusedPost ? 20 : 4}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              </article>

              {shouldRenderAdAfter && adSlotIndex !== undefined && (
                <AdUnitCard
                  slotIndex={adSlotIndex + 1}
                  placement="infeed-post"
                  adPreferences={adPreferences}
                  contextualTags={post.tags}
                  onOpenAdSettings={onOpenAdSettings}
                />
              )}
            </React.Fragment>
          );
        });
        })()}
      </section>
    </div>
  );
};
