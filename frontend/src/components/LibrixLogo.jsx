import React from 'react';

export function LibrixLogo({ dark = false, compact = false }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`flex h-9 w-9 items-center justify-center rounded-xl ${
          dark ? 'bg-white/10 ring-1 ring-white/15' : 'bg-navy-900'
        }`}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          {/* Open book left & right pages */}
          <path
            d="M3.5 6.5C3.5 5.67 4.17 5 5 5H9.2C10.75 5 12 6.25 12 7.8V18.5C12 17.4 11.1 16.5 10 16.5H5C4.17 16.5 3.5 15.83 3.5 15V6.5Z"
            stroke="#FFFFFF"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path
            d="M20.5 6.5C20.5 5.67 19.83 5 19 5H14.8C13.25 5 12 6.25 12 7.8V18.5C12 17.4 12.9 16.5 14 16.5H19C19.83 16.5 20.5 15.83 20.5 15V6.5Z"
            stroke="#60A5FA"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          {/* Digital node accent */}
          <circle cx="16.5" cy="9.5" r="1.4" fill="#34D399" />
          <path d="M6.5 9.5H9.2M6.5 12.5H9.2" stroke="#DBEAFE" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span
            className={`text-lg font-bold tracking-tight ${
              dark ? 'text-white' : 'text-navy-900'
            }`}
          >
            LIBRIX
          </span>
          <span
            className={`mt-0.5 text-[10px] font-medium tracking-wide uppercase ${
              dark ? 'text-slate-300' : 'text-slate-500'
            }`}
          >
            Digital Library
          </span>
        </div>
      )}
    </div>
  );
}
