/**
 * Cấu hình Bảng màu Dark Telemetry & Kiểu chữ (Tailwind CSS)
 * Dự án: TouchAudio Map v2.4 - Trường THPT Thạch Thất
 */
tailwind.config = {
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        "surface-container-highest": "#2d3449",
        "secondary": "#ffb95f",
        "surface-bright": "#31394d",
        "inverse-surface": "#dae2fd",
        "error": "#ffb4ab",
        "surface-container-lowest": "#060e20",
        "background": "#0b1326",
        "on-primary-fixed": "#001e2c",
        "surface": "#0b1326",
        "surface-container-low": "#131b2e",
        "surface-dim": "#0b1326",
        "inverse-on-surface": "#283044",
        "tertiary": "#56e5a9",
        "on-secondary-fixed-variant": "#653e00",
        "on-error": "#690005",
        "tertiary-fixed": "#6ffbbe",
        "primary-fixed": "#c4e7ff",
        "surface-container-high": "#222a3d",
        "primary": "#8ed5ff",
        "on-error-container": "#ffdad6",
        "outline": "#87929a",
        "on-tertiary-container": "#004e34",
        "on-background": "#dae2fd",
        "surface-container": "#171f33",
        "primary-container": "#38bdf8",
        "on-secondary": "#472a00",
        "secondary-fixed-dim": "#ffb95f",
        "error-container": "#93000a",
        "primary-fixed-dim": "#7bd0ff",
        "on-tertiary": "#003824",
        "on-secondary-container": "#5b3800",
        "inverse-primary": "#00668a",
        "secondary-container": "#ee9800",
        "on-secondary-fixed": "#2a1700",
        "on-surface-variant": "#bdc8d1",
        "tertiary-container": "#30c88f",
        "tertiary-fixed-dim": "#4edea3",
        "surface-variant": "#2d3449",
        "on-tertiary-fixed": "#002113",
        "on-primary-container": "#004965",
        "outline-variant": "#3e484f",
        "surface-tint": "#7bd0ff",
        "on-tertiary-fixed-variant": "#005236",
        "on-primary": "#00354a",
        "on-primary-fixed-variant": "#004c69",
        "secondary-fixed": "#ffddb8",
        "on-surface": "#dae2fd"
      },
      borderRadius: {
        "DEFAULT": "0.25rem",
        "lg": "0.5rem",
        "xl": "0.75rem",
        "full": "9999px"
      },
      spacing: {
        "space-md": "1rem",
        "space-sm": "0.5rem",
        "space-lg": "1.5rem",
        "gutter": "1.5rem",
        "space-xl": "2.5rem",
        "gutter-mobile": "1rem",
        "margin-mobile": "1rem",
        "margin": "2rem",
        "space-xs": "0.25rem"
      },
      fontFamily: {
        "body-lg": ["Inter"],
        "body-sm": ["Inter"],
        "headline-lg": ["Inter"],
        "headline-xl": ["Inter"],
        "label-lg": ["Space Grotesk"],
        "headline-md": ["Inter"],
        "label-md": ["Space Grotesk"],
        "label-sm": ["Space Grotesk"],
        "headline-lg-mobile": ["Inter"],
        "body-md": ["Inter"],
        "headline-sm": ["Inter"],
        "headline-xl-mobile": ["Inter"]
      },
      fontSize: {
        "body-lg": ["18px", { "lineHeight": "28px", "letterSpacing": "0.01em", "fontWeight": "500" }],
        "body-sm": ["14px", { "lineHeight": "20px", "letterSpacing": "0.02em", "fontWeight": "400" }],
        "headline-lg": ["32px", { "lineHeight": "40px", "letterSpacing": "-0.01em", "fontWeight": "700" }],
        "headline-xl": ["40px", { "lineHeight": "48px", "letterSpacing": "-0.02em", "fontWeight": "800" }],
        "label-lg": ["16px", { "lineHeight": "20px", "letterSpacing": "0.06em", "fontWeight": "700" }],
        "headline-md": ["24px", { "lineHeight": "32px", "letterSpacing": "0em", "fontWeight": "700" }],
        "label-md": ["13px", { "lineHeight": "18px", "letterSpacing": "0.08em", "fontWeight": "600" }],
        "label-sm": ["11px", { "lineHeight": "14px", "letterSpacing": "0.1em", "fontWeight": "700" }],
        "headline-lg-mobile": ["24px", { "lineHeight": "32px", "letterSpacing": "0em", "fontWeight": "700" }],
        "body-md": ["16px", { "lineHeight": "24px", "letterSpacing": "0.01em", "fontWeight": "400" }],
        "headline-sm": ["20px", { "lineHeight": "28px", "letterSpacing": "0em", "fontWeight": "600" }],
        "headline-xl-mobile": ["30px", { "lineHeight": "38px", "letterSpacing": "-0.01em", "fontWeight": "800" }]
      }
    }
  }
};

