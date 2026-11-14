import React, { useState } from 'react';
import { MoreVertical, Share2, Flag, X } from 'lucide-react';
import { ShortsLogoIcon } from './YouTubeIcons';
import { formatViews } from '../utils/youtubeLogic';
import type { ShortItem } from '../types/youtube';

interface ShortsShelfProps {
  shorts: ShortItem[];
  onOpenShort: (shortId: string) => void;
  onShareShort: (shortId: string) => void;
  onReport: () => void;
}

export function ShortsShelf({ shorts, onOpenShort, onShareShort, onReport }: ShortsShelfProps) {
  const [hidden, setHidden] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  if (hidden || shorts.length === 0) return null;

  return (
    <section aria-label="Shorts" className="my-8 py-4 border-y border-black/10 dark:border-white/10">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <ShortsLogoIcon className="w-6 h-6" />
          <h2 className="text-[20px] font-bold tracking-tight text-[#0f0f0f] dark:text-[#f1f1f1]">
            Shorts
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setHidden(true)}
          aria-label="Hide Shorts shelf"
          title="Not interested"
          className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 text-[#606060] dark:text-[#aaa]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
        {shorts.slice(0, 5).map((item) => (
          <article key={item.id} className="group flex flex-col relative">
            <button
              type="button"
              onClick={() => onOpenShort(item.id)}
              aria-label={`Watch Short: ${item.title}`}
              className="w-full aspect-[9/16] rounded-xl overflow-hidden bg-[#e5e5e5] dark:bg-[#272727] relative text-left focus-visible:outline-2 focus-visible:outline-[#065fd4]"
            >
              <img
                src={item.thumbnail}
                alt={item.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            </button>

            <div className="mt-2.5 flex items-start justify-between gap-1">
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => onOpenShort(item.id)}
                  className="text-left text-[14px] font-semibold leading-[20px] text-[#0f0f0f] dark:text-[#f1f1f1] line-clamp-2"
                >
                  {item.title}
                </button>
                <p className="mt-1 text-[13px] text-[#606060] dark:text-[#aaaaaa] tabular-nums">
                  {formatViews(item.views)}
                </p>
              </div>

              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setOpenMenuId(openMenuId === item.id ? null : item.id)}
                  aria-label={`More options for ${item.title}`}
                  className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>

                {openMenuId === item.id && (
                  <div className="absolute right-0 top-8 w-40 bg-white dark:bg-[#282828] rounded-xl shadow-xl border border-black/10 dark:border-white/10 py-1.5 z-20 text-sm">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuId(null);
                        onShareShort(item.id);
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-[#f2f2f2] dark:hover:bg-[#3e3e3e] text-left"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>Share</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuId(null);
                        onReport();
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-[#f2f2f2] dark:hover:bg-[#3e3e3e] text-left"
                    >
                      <Flag className="w-4 h-4" />
                      <span>Report</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
