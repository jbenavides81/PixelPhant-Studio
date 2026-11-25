; The installer's own settings, added to electron-builder's NSIS script.
; The line at the bottom of every installer page: the name, the version and "by BC6" (build prompt, section 4).
; Saved as UTF-8 with a byte-order mark, so NSIS reads the Ω.
!macro customHeader
  BrandingText "PixelPhantΩ Studio ${VERSION}, by BC6"
!macroend
