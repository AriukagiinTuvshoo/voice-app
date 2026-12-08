"""
Phantom Wave Ribbon — True 32-bit Per-Pixel Alpha (ULW_ALPHA) Crimson Aurora HUD.

Replaces the legacy opaque Tkinter box completely. Uses native Win32
UpdateLayeredWindow (32-bit premultiplied BGRA) composited directly by DWM:
  - Idle state: No square box on screen — only a whisper-thin 4px glowing ruby
    breath line at the bottom center (or completely hidden when visible=False).
  - Recording state:
      1. Full-width bottom Crimson Liquid Aurora Wave (screen_w x 200px):
         3 overlapping silky ribbons (#FF1744, #FF2E63, #FF6B8B) fading smoothly
         upward (alpha 0.85 -> 0.0), mic-reactive amplitude + sparkling stars.
      2. Frameless center glowing 48px Ruby Mic Orb + pulsing ring + symmetrical
         tapering equalizer bars + anti-aliased "VOICE · AUTO" with soft shadow.
      3. Full-screen 4-edge soft Crimson Edge Aura (25-40px inward feather).
      4. 100% Click-Through & Zero Focus Stealing (WS_EX_TRANSPARENT | WS_EX_NOACTIVATE).
  - Completion state: 0.35s luminous emerald-green confirmation flash, then
    smoothly fades away.
"""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import math
import os
import threading
import time
from typing import Callable, Optional

import numpy as np

try:
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
    HAS_PIL = True
except Exception:
    HAS_PIL = False


if os.name == "nt":
    _user32 = ctypes.windll.user32
    _gdi32 = ctypes.windll.gdi32
    _kernel32 = ctypes.windll.kernel32

    WS_POPUP = 0x80000000
    WS_EX_TOPMOST = 0x00000008
    WS_EX_TRANSPARENT = 0x00000020
    WS_EX_TOOLWINDOW = 0x00000080
    WS_EX_LAYERED = 0x00080000
    WS_EX_NOACTIVATE = 0x08000000

    SW_SHOWNOACTIVATE = 4
    SW_HIDE = 0
    HWND_TOPMOST = wintypes.HWND(-1)
    SWP_NOMOVE = 0x0002
    SWP_NOSIZE = 0x0001
    SWP_NOACTIVATE = 0x0010

    ULW_ALPHA = 0x00000002
    AC_SRC_OVER = 0x00
    AC_SRC_ALPHA = 0x01
    DIB_RGB_COLORS = 0

    WM_MOUSEACTIVATE = 0x0021
    MA_NOACTIVATE = 3
    PM_REMOVE = 0x0001

    SM_CXSCREEN = 0
    SM_CYSCREEN = 1

    WNDPROC = ctypes.WINFUNCTYPE(
        ctypes.c_longlong if ctypes.sizeof(ctypes.c_void_p) == 8 else ctypes.c_long,
        wintypes.HWND,
        wintypes.UINT,
        wintypes.WPARAM,
        wintypes.LPARAM,
    )

    class POINT(ctypes.Structure):
        _fields_ = [("x", wintypes.LONG), ("y", wintypes.LONG)]

    class SIZE(ctypes.Structure):
        _fields_ = [("cx", wintypes.LONG), ("cy", wintypes.LONG)]

    class BLENDFUNCTION(ctypes.Structure):
        _fields_ = [
            ("BlendOp", ctypes.c_ubyte),
            ("BlendFlags", ctypes.c_ubyte),
            ("SourceConstantAlpha", ctypes.c_ubyte),
            ("AlphaFormat", ctypes.c_ubyte),
        ]

    class BITMAPINFOHEADER(ctypes.Structure):
        _fields_ = [
            ("biSize", wintypes.DWORD),
            ("biWidth", wintypes.LONG),
            ("biHeight", wintypes.LONG),
            ("biPlanes", wintypes.WORD),
            ("biBitCount", wintypes.WORD),
            ("biCompression", wintypes.DWORD),
            ("biSizeImage", wintypes.DWORD),
            ("biXPelsPerMeter", wintypes.LONG),
            ("biYPelsPerMeter", wintypes.LONG),
            ("biClrUsed", wintypes.DWORD),
            ("biClrImportant", wintypes.DWORD),
        ]

    class BITMAPINFO(ctypes.Structure):
        _fields_ = [("bmiHeader", BITMAPINFOHEADER), ("bmiColors", wintypes.DWORD * 3)]

    class WNDCLASSEXW(ctypes.Structure):
        _fields_ = [
            ("cbSize", wintypes.UINT),
            ("style", wintypes.UINT),
            ("lpfnWndProc", WNDPROC),
            ("cbClsExtra", ctypes.c_int),
            ("cbWndExtra", ctypes.c_int),
            ("hInstance", wintypes.HINSTANCE),
            ("hIcon", wintypes.HICON),
            ("hCursor", wintypes.HANDLE),
            ("hbrBackground", wintypes.HBRUSH),
            ("lpszMenuName", wintypes.LPCWSTR),
            ("lpszClassName", wintypes.LPCWSTR),
            ("hIconSm", wintypes.HICON),
        ]

    class MSG(ctypes.Structure):
        _fields_ = [
            ("hwnd", wintypes.HWND),
            ("message", wintypes.UINT),
            ("wParam", wintypes.WPARAM),
            ("lParam", wintypes.LPARAM),
            ("time", wintypes.DWORD),
            ("pt", POINT),
        ]

    # Explicit 64-bit-safe Win32 signatures
    _kernel32.GetModuleHandleW.argtypes = [wintypes.LPCWSTR]
    _kernel32.GetModuleHandleW.restype = wintypes.HMODULE
    _user32.OpenWindowStationW.argtypes = [wintypes.LPCWSTR, wintypes.BOOL, wintypes.DWORD]
    _user32.OpenWindowStationW.restype = wintypes.HANDLE
    _user32.SetProcessWindowStation.argtypes = [wintypes.HANDLE]
    _user32.SetProcessWindowStation.restype = wintypes.BOOL
    _user32.OpenDesktopW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    _user32.OpenDesktopW.restype = wintypes.HANDLE
    _user32.SetThreadDesktop.argtypes = [wintypes.HANDLE]
    _user32.SetThreadDesktop.restype = wintypes.BOOL
    _user32.RegisterClassExW.argtypes = [ctypes.POINTER(WNDCLASSEXW)]
    _user32.RegisterClassExW.restype = wintypes.ATOM
    _user32.CreateWindowExW.argtypes = [
        wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD,
        ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
        wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, wintypes.LPVOID,
    ]
    _user32.CreateWindowExW.restype = wintypes.HWND
    _user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
    _user32.ShowWindow.restype = wintypes.BOOL
    _user32.SetWindowPos.argtypes = [
        wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.UINT,
    ]
    _user32.SetWindowPos.restype = wintypes.BOOL
    _user32.DestroyWindow.argtypes = [wintypes.HWND]
    _user32.DestroyWindow.restype = wintypes.BOOL
    _user32.GetDC.argtypes = [wintypes.HWND]
    _user32.GetDC.restype = wintypes.HDC
    _user32.ReleaseDC.argtypes = [wintypes.HWND, wintypes.HDC]
    _user32.ReleaseDC.restype = ctypes.c_int
    _user32.PeekMessageW.argtypes = [ctypes.POINTER(MSG), wintypes.HWND, wintypes.UINT, wintypes.UINT, wintypes.UINT]
    _user32.PeekMessageW.restype = wintypes.BOOL
    _user32.TranslateMessage.argtypes = [ctypes.POINTER(MSG)]
    _user32.TranslateMessage.restype = wintypes.BOOL
    _user32.DispatchMessageW.argtypes = [ctypes.POINTER(MSG)]
    _user32.DispatchMessageW.restype = ctypes.c_longlong if ctypes.sizeof(ctypes.c_void_p) == 8 else ctypes.c_long
    _user32.DefWindowProcW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    _user32.DefWindowProcW.restype = ctypes.c_longlong if ctypes.sizeof(ctypes.c_void_p) == 8 else ctypes.c_long
    _user32.UpdateLayeredWindow.argtypes = [
        wintypes.HWND, wintypes.HDC, ctypes.POINTER(POINT), ctypes.POINTER(SIZE),
        wintypes.HDC, ctypes.POINTER(POINT), wintypes.COLORREF, ctypes.POINTER(BLENDFUNCTION), wintypes.DWORD,
    ]
    _user32.UpdateLayeredWindow.restype = wintypes.BOOL
    _gdi32.CreateCompatibleDC.argtypes = [wintypes.HDC]
    _gdi32.CreateCompatibleDC.restype = wintypes.HDC
    _gdi32.SelectObject.argtypes = [wintypes.HDC, wintypes.HGDIOBJ]
    _gdi32.SelectObject.restype = wintypes.HGDIOBJ
    _gdi32.DeleteObject.argtypes = [wintypes.HGDIOBJ]
    _gdi32.DeleteObject.restype = wintypes.BOOL
    _gdi32.DeleteDC.argtypes = [wintypes.HDC]
    _gdi32.DeleteDC.restype = wintypes.BOOL
    _gdi32.CreateDIBSection.argtypes = [
        wintypes.HDC, ctypes.POINTER(BITMAPINFO), wintypes.UINT,
        ctypes.POINTER(ctypes.c_void_p), wintypes.HANDLE, wintypes.DWORD,
    ]
    _gdi32.CreateDIBSection.restype = wintypes.HBITMAP


def attach_hud_thread_to_interactive_desktop() -> bool:
    """Attach the calling thread to WinSta0\\Default so layered windows render on the physical monitor."""
    if os.name != "nt":
        return False
    try:
        hwinsta = _user32.OpenWindowStationW("WinSta0", False, 0x0000037F)
        if hwinsta:
            _user32.SetProcessWindowStation(hwinsta)
        hdesk = _user32.OpenDesktopW("Default", 0, False, 0x000001FF)
        if hdesk:
            return bool(_user32.SetThreadDesktop(hdesk))
    except Exception:
        pass
    return False


def _create_dib_surface(width: int, height: int):
    """Create a 32-bit top-down BGRA DIBSection backed by a writable NumPy array."""
    screen_dc = _user32.GetDC(None)
    mem_dc = _gdi32.CreateCompatibleDC(screen_dc)
    bmi = BITMAPINFO()
    bmi.bmiHeader.biSize = ctypes.sizeof(BITMAPINFOHEADER)
    bmi.bmiHeader.biWidth = width
    bmi.bmiHeader.biHeight = -height  # top-down
    bmi.bmiHeader.biPlanes = 1
    bmi.bmiHeader.biBitCount = 32
    bmi.bmiHeader.biCompression = 0  # BI_RGB

    bits_ptr = ctypes.c_void_p()
    hbm = _gdi32.CreateDIBSection(
        mem_dc, ctypes.byref(bmi), DIB_RGB_COLORS, ctypes.byref(bits_ptr), None, 0
    )
    old_bm = _gdi32.SelectObject(mem_dc, hbm)
    _user32.ReleaseDC(None, screen_dc)

    buf_type = ctypes.c_uint8 * (width * height * 4)
    arr = np.ctypeslib.as_array(buf_type.from_address(bits_ptr.value)).reshape((height, width, 4))
    return mem_dc, hbm, old_bm, arr


def _destroy_dib_surface(mem_dc, hbm, old_bm):
    try:
        if mem_dc and old_bm:
            _gdi32.SelectObject(mem_dc, old_bm)
        if hbm:
            _gdi32.DeleteObject(hbm)
        if mem_dc:
            _gdi32.DeleteDC(mem_dc)
    except Exception:
        pass


HUD_THEMES: dict[str, dict] = {
    "crimson": {
        "edge": (255.0, 23.0, 68.0),
        "edge_hot": (0.0, 75.0, 55.0),
        "mist": (225.0, 18.0, 62.0),
        "waves": ((255.0, 23.0, 68.0), (255.0, 46.0, 99.0), (255.0, 107.0, 139.0)),
        "core": (255.0, 218.0, 228.0),
        "bars": (255.0, 190.0, 210.0),
        "halo": (255.0, 35.0, 82.0),
        "body": (225.0, 26.0, 66.0),
        "rim": (255.0, 185.0, 205.0),
        "idle": (255.0, 35.0, 105.0),
    },
    "azure": {
        "edge": (0.0, 174.0, 255.0),
        "edge_hot": (90.0, 65.0, 0.0),
        "mist": (14.0, 140.0, 235.0),
        "waves": ((0.0, 180.0, 255.0), (0.0, 229.0, 255.0), (96.0, 165.0, 250.0)),
        "core": (220.0, 248.0, 255.0),
        "bars": (186.0, 236.0, 255.0),
        "halo": (14.0, 185.0, 255.0),
        "body": (2.0, 132.0, 220.0),
        "rim": (186.0, 238.0, 255.0),
        "idle": (0.0, 200.0, 255.0),
    },
    "emerald": {
        "edge": (16.0, 195.0, 132.0),
        "edge_hot": (80.0, 50.0, 65.0),
        "mist": (10.0, 165.0, 112.0),
        "waves": ((16.0, 185.0, 129.0), (52.0, 211.0, 153.0), (5.0, 150.0, 105.0)),
        "core": (220.0, 255.0, 240.0),
        "bars": (195.0, 252.0, 228.0),
        "halo": (16.0, 215.0, 145.0),
        "body": (10.0, 168.0, 112.0),
        "rim": (185.0, 250.0, 222.0),
        "idle": (20.0, 220.0, 150.0),
    },
    "violet": {
        "edge": (168.0, 65.0, 255.0),
        "edge_hot": (65.0, 95.0, 0.0),
        "mist": (132.0, 38.0, 225.0),
        "waves": ((147.0, 51.0, 234.0), (192.0, 132.0, 252.0), (232.0, 121.0, 249.0)),
        "core": (245.0, 228.0, 255.0),
        "bars": (233.0, 205.0, 255.0),
        "halo": (168.0, 75.0, 255.0),
        "body": (126.0, 34.0, 206.0),
        "rim": (236.0, 205.0, 255.0),
        "idle": (182.0, 92.0, 255.0),
    },
    "obsidian": {
        "edge": (28.0, 34.0, 48.0),
        "edge_hot": (155.0, 165.0, 182.0),
        "mist": (18.0, 22.0, 32.0),
        "waves": ((185.0, 198.0, 218.0), (226.0, 232.0, 240.0), (100.0, 116.0, 139.0)),
        "core": (250.0, 252.0, 255.0),
        "bars": (226.0, 234.0, 246.0),
        "halo": (175.0, 188.0, 208.0),
        "body": (26.0, 31.0, 44.0),
        "rim": (235.0, 242.0, 252.0),
        "idle": (210.0, 220.0, 235.0),
    },
}


def _render_edge_glow_bgra(width: int, height: int, out_bgra: np.ndarray, theme_name: str = "crimson") -> None:
    """
    Pre-render a soft 36px-feathered 4-edge Aurora Aura around the entire monitor.
    Zero sharp lines — pure liquid light fading smoothly inward.
    """
    pal = HUD_THEMES.get(theme_name, HUD_THEMES["crimson"])
    ys = np.arange(height, dtype=np.float32)[:, None]
    xs = np.arange(width, dtype=np.float32)[None, :]

    g_top = np.clip(1.0 - ys / 36.0, 0.0, 1.0) ** 2.4
    g_left = np.clip(1.0 - xs / 38.0, 0.0, 1.0) ** 2.4
    g_right = np.clip(1.0 - ((width - 1) - xs) / 38.0, 0.0, 1.0) ** 2.4
    g_bot = np.clip(1.0 - ((height - 1) - ys) / 64.0, 0.0, 1.0) ** 2.2

    edge = np.maximum(np.maximum(g_top * 0.72, g_bot * 0.68), np.maximum(g_left * 0.76, g_right * 0.76))
    corner = np.maximum(g_top, g_bot) * np.maximum(g_left, g_right)
    alpha = np.clip(edge * 0.74 + corner * 0.28, 0.0, 0.88)

    hot = np.clip(edge ** 2.0, 0.0, 1.0)
    er, eg, eb = pal["edge"]
    hr, hg, hb = pal["edge_hot"]
    r = np.clip(er + hr * hot, 0.0, 255.0)
    g = np.clip(eg + hg * hot, 0.0, 255.0)
    b = np.clip(eb + hb * hot, 0.0, 255.0)

    out_bgra[:, :, 0] = np.clip(b * alpha, 0, 255).astype(np.uint8)
    out_bgra[:, :, 1] = np.clip(g * alpha, 0, 255).astype(np.uint8)
    out_bgra[:, :, 2] = np.clip(r * alpha, 0, 255).astype(np.uint8)
    out_bgra[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)


def _render_label_rgba(text: str, width: int = 360, height: int = 34) -> Optional[np.ndarray]:
    """Render crisp anti-aliased white text with soft dark drop shadow via Pillow."""
    if not HAS_PIL:
        return None
    img = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    shadow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    font = None
    for fpath in (
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
    ):
        if os.path.isfile(fpath):
            try:
                font = ImageFont.truetype(fpath, 15)
                break
            except Exception:
                pass
    if font is None:
        font = ImageFont.load_default()

    # Measure text centered
    draw_s = ImageDraw.Draw(shadow)
    bbox = draw_s.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = (width - tw) // 2
    ty = (height - th) // 2 - 1

    draw_s.text((tx, ty + 1), text, font=font, fill=(10, 4, 8, 225))
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=3.0))

    draw_fg = ImageDraw.Draw(img)
    draw_fg.text((tx, ty), text, font=font, fill=(255, 245, 248, 255))

    combined = Image.alpha_composite(shadow, img)
    return np.array(combined, dtype=np.float32)  # [H, W, 4] RGBA (unpremultiplied)


class PhantomWaveRibbonRenderer:
    """
    1:1 'Phantom Wave Ribbon' Renderer (Image-3 inspired):
      - Full screen width x 200px bottom aurora ribbon
      - 3 silky crimson-ruby-rose flowing waves (#FF1744, #FF2E63, #FF6B8B)
      - Frameless glowing 48px Ruby Mic Orb + pulsing ring + symmetrical EQ
      - Floating anti-aliased 'VOICE · AUTO' label above the orb
      - Emerald-green 0.35s completion flash on success
      - Whisper-thin 4px ruby breath line in idle mode
    """

    def __init__(self, width: int, height: int = 200):
        self.w = width
        self.h = height
        self.x = np.linspace(0.0, 1.0, width, dtype=np.float32)  # [W]
        self.y = np.arange(height, dtype=np.float32)[:, None]    # [H, 1]

        # Full-width smooth horizontal envelope (gentle edge feather so it fills screen width)
        self.h_fade = np.clip(np.maximum(0.0, np.sin(self.x * math.pi)) * 2.4, 0.0, 1.0) ** 0.45

        # Smooth upward bottom mist gradient (alpha 0.85 at bottom -> 0.0 upward)
        self.bottom_mist = np.clip((self.y - height * 0.28) / (height * 0.72), 0.0, 1.0) ** 2.35

        # Center coordinates for the frameless 48px (r=24) glowing Ruby Mic Orb
        self.cx = width * 0.5
        self.cy = height - 48.0
        dx = np.arange(width, dtype=np.float32)[None, :] - self.cx
        dy = self.y - self.cy
        self.orb_dist = np.sqrt(dx * dx + dy * dy)

        # Crisp white microphone glyph inside orb (48px orb -> clean scaled mic icon)
        mic_head = (
            ((np.abs(dx) <= 4.2) & (dy >= -11.5) & (dy <= 1.2))
            | ((dx * dx + (dy + 11.5) ** 2) <= 4.2 ** 2)
            | ((dx * dx + (dy - 1.2) ** 2) <= 4.2 ** 2)
        )
        cradle_r = np.sqrt(dx * dx + (dy - 0.8) ** 2)
        mic_cradle = (cradle_r >= 6.8) & (cradle_r <= 8.9) & (dy >= -1.2)
        mic_stem = (np.abs(dx) <= 1.15) & (dy >= 8.0) & (dy <= 13.0)
        mic_base = (np.abs(dx) <= 5.2) & (dy >= 12.2) & (dy <= 14.2)
        self.mic_mask = (mic_head | mic_cradle | mic_stem | mic_base).astype(np.float32)

        # Sparkling star particles inside the bottom aurora
        rng = np.random.default_rng(77)
        self.num_sparks = 34
        self.spark_x = rng.uniform(0.03, 0.97, self.num_sparks).astype(np.float32)
        self.spark_y = rng.uniform(height * 0.42, height * 0.92, self.num_sparks).astype(np.float32)
        self.spark_phase = rng.uniform(0.0, math.tau, self.num_sparks).astype(np.float32)
        self.spark_speed = rng.uniform(1.6, 3.8, self.num_sparks).astype(np.float32)

        # Label cache
        self._label_cache: dict[str, Optional[np.ndarray]] = {}

    def _get_label(self, text: str) -> Optional[np.ndarray]:
        if text not in self._label_cache:
            self._label_cache[text] = _render_label_rgba(text, width=360, height=34)
        return self._label_cache[text]

    def render_idle_line(self, out_bgra: np.ndarray, t: float, theme_name: str = "crimson") -> None:
        """Render a whisper-thin 4px glowing breath line at the very bottom center (no box!)."""
        out_bgra.fill(0)
        pal = HUD_THEMES.get(theme_name, HUD_THEMES["crimson"])
        ir, ig, ib = pal["idle"]
        h, w = self.h, self.w
        breath = 0.42 + 0.28 * math.sin(t * 2.2)
        half_len = 54
        x0 = max(0, int(self.cx - half_len))
        x1 = min(w, int(self.cx + half_len))
        xs = np.linspace(-1.0, 1.0, x1 - x0, dtype=np.float32)
        hx = np.maximum(0.0, 1.0 - xs * xs) ** 1.4  # soft horizontal taper

        y0 = max(0, h - 10)
        ys = np.arange(y0, h, dtype=np.float32)[:, None]
        vy = np.exp(-0.5 * ((ys - (h - 3.5)) / 2.2) ** 2)

        alpha = np.clip(vy * hx[None, :] * breath, 0.0, 0.85)
        out_bgra[y0:h, x0:x1, 0] = np.clip(ib * alpha, 0, 255).astype(np.uint8)  # B
        out_bgra[y0:h, x0:x1, 1] = np.clip(ig * alpha, 0, 255).astype(np.uint8)  # G
        out_bgra[y0:h, x0:x1, 2] = np.clip(ir * alpha, 0, 255).astype(np.uint8)  # R
        out_bgra[y0:h, x0:x1, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)

    def render(
        self,
        out_bgra: np.ndarray,
        t: float,
        energy: float,
        levels: list[int],
        opacity: float,
        label_text: str = "VOICE · AUTO",
        emerald_mix: float = 0.0,
        theme_name: str = "crimson",
    ) -> None:
        pal = HUD_THEMES.get(theme_name, HUD_THEMES["crimson"])
        h, w = self.h, self.w
        x = self.x
        y = self.y
        e = max(0.0, min(1.0, energy))
        em = max(0.0, min(1.0, emerald_mix))
        amp_scale = 1.0 + e * 1.25

        # Mix active theme palette with Emerald completion flash (#10B981, #34D399)
        def _mix(c_base, c_grn):
            return (
                c_base[0] * (1.0 - em) + c_grn[0] * em,
                c_base[1] * (1.0 - em) + c_grn[1] * em,
                c_base[2] * (1.0 - em) + c_grn[2] * em,
            )

        # 1. Full-width bottom translucent mist (alpha 0.85 -> 0.0)
        mist_col = _mix(pal["mist"], (16.0, 185.0, 129.0))
        mist = self.bottom_mist * (0.48 + 0.24 * e) * self.h_fade[None, :]
        r_acc = mist * mist_col[0]
        g_acc = mist * mist_col[1]
        b_acc = mist * mist_col[2]
        a_acc = mist * 0.86

        # 2. Three silky overlapping flowing Aurora Ribbons across entire screen width
        w1, w2, w3 = pal["waves"]
        core_col = _mix(pal["core"], (220.0, 255.0, 240.0))
        waves = [
            (h - 46.0, 24.0 * amp_scale, 1.8, 2.0, 18.0, w1, (16.0, 185.0, 129.0), 0.76),
            (h - 34.0, 18.0 * amp_scale, 2.9, -2.7, 12.0, w2, (52.0, 211.0, 153.0), 0.72),
            (h - 56.0, 28.0 * amp_scale, 1.25, 1.35, 26.0, w3, (110.0, 231.0, 183.0), 0.52),
        ]
        for base_y, amp, freq, speed, thick, c_base, c_grn, strength in waves:
            cr, cg, cb = _mix(c_base, c_grn)
            wy = base_y + amp * np.sin(x * math.tau * freq + t * speed) * (0.45 + 0.55 * np.sin(x * math.pi))
            dist = np.abs(y - wy[None, :])
            glow = np.exp(-0.5 * (dist / thick) ** 2) * self.h_fade[None, :] * strength
            core = np.exp(-0.5 * (dist / max(2.4, thick * 0.20)) ** 2) * self.h_fade[None, :] * (0.58 + 0.34 * e)
            r_acc += glow * cr + core * core_col[0]
            g_acc += glow * cg + core * core_col[1]
            b_acc += glow * cb + core * core_col[2]
            a_acc = np.maximum(a_acc, np.clip(glow + core * 0.85, 0.0, 0.94))

        # 3. Symmetrical horizontal equalizer bars radiating left & right from the 48px Mic Orb
        bar_count = 20
        bar_spacing = 7
        lv = levels if levels else [6, 10, 14, 10, 6]
        bc = _mix(pal["bars"], (209.0, 250.0, 229.0))
        for idx in range(bar_count):
            taper = max(0.12, 1.0 - (idx / float(bar_count)) ** 1.1)
            raw_lvl = lv[idx % len(lv)]
            wave_mod = 0.5 + 0.5 * math.sin(t * 9.5 + idx * 0.62)
            bar_h = max(2.5, min(28.0, (raw_lvl * 1.18 + wave_mod * 7.0 * (0.28 + e)) * taper))
            offset = 38 + idx * bar_spacing
            for sign in (-1, 1):
                bx = int(self.cx + sign * offset)
                if 2 <= bx < w - 2:
                    y0 = max(0, int(self.cy - bar_h))
                    y1 = min(h, int(self.cy + bar_h))
                    x0 = max(0, bx - 1)
                    x1 = min(w, bx + 2)
                    bar_a = 0.88 * taper
                    r_acc[y0:y1, x0:x1] += bc[0] * bar_a
                    g_acc[y0:y1, x0:x1] += bc[1] * bar_a
                    b_acc[y0:y1, x0:x1] += bc[2] * bar_a
                    a_acc[y0:y1, x0:x1] = np.maximum(a_acc[y0:y1, x0:x1], bar_a)

        # 4. Frameless Glowing 48px (r=24) Mic Orb + Pulsing Halo Ring
        pulse_r = 24.0 + 3.2 * e + 1.4 * math.sin(t * 5.2)
        d = self.orb_dist
        halo_col = _mix(pal["halo"], (16.0, 220.0, 150.0))
        halo = np.exp(-0.5 * (d / (pulse_r * 1.45)) ** 2) * (0.82 + 0.18 * e)
        r_acc += halo * halo_col[0]
        g_acc += halo * halo_col[1]
        b_acc += halo * halo_col[2]
        a_acc = np.maximum(a_acc, np.clip(halo, 0.0, 0.96))

        # Expanding subtle outer pulse ring
        ring_r = pulse_r + 6.0 + 8.0 * ((t * 0.9) % 1.0)
        ring_fade = max(0.0, 1.0 - ((t * 0.9) % 1.0))
        ring = np.exp(-0.5 * ((d - ring_r) / 1.8) ** 2) * ring_fade * (0.55 + 0.3 * e)
        rim_col = _mix(pal["rim"], (185.0, 250.0, 222.0))
        r_acc += ring * rim_col[0]
        g_acc += ring * rim_col[1]
        b_acc += ring * rim_col[2]
        a_acc = np.maximum(a_acc, np.clip(ring, 0.0, 0.85))

        # Translucent glowing glass orb body + bright specular rim
        orb_body = np.clip((pulse_r - d) * 0.8, 0.0, 1.0)
        orb_rim = np.exp(-0.5 * ((d - pulse_r) / 2.0) ** 2) * 0.95
        b0, b1, b2 = pal["body"]
        body_col = _mix((min(255.0, b0 + 25.0 * e), min(255.0, b1 + 25.0 * e), min(255.0, b2 + 25.0 * e)), (16.0, 185.0, 129.0))
        r_acc = r_acc * (1.0 - orb_body) + orb_body * body_col[0] + orb_rim * rim_col[0]
        g_acc = g_acc * (1.0 - orb_body) + orb_body * body_col[1] + orb_rim * rim_col[1]
        b_acc = b_acc * (1.0 - orb_body) + orb_body * body_col[2] + orb_rim * rim_col[2]
        a_acc = np.maximum(a_acc, np.clip(orb_body * 0.95 + orb_rim, 0.0, 1.0))

        # Crisp white microphone glyph
        mm = self.mic_mask
        r_acc = r_acc * (1.0 - mm) + mm * 255.0
        g_acc = g_acc * (1.0 - mm) + mm * 250.0
        b_acc = b_acc * (1.0 - mm) + mm * 252.0
        a_acc = np.maximum(a_acc, mm)

        # 5. Sparkling micro-stars inside the bottom aurora
        for i in range(self.num_sparks):
            twinkle = 0.5 + 0.5 * math.sin(t * float(self.spark_speed[i]) + float(self.spark_phase[i]))
            if twinkle < 0.35:
                continue
            sx = int((float(self.spark_x[i]) + 0.012 * math.sin(t * 0.7 + i)) * (w - 8)) + 4
            sy = int(float(self.spark_y[i]) - 7.0 * math.sin(t * 1.1 + i))
            if 2 <= sx < w - 2 and 2 <= sy < h - 2:
                br = (twinkle - 0.35) / 0.65
                r_acc[sy - 1:sy + 2, sx - 1:sx + 2] += 255.0 * br
                g_acc[sy - 1:sy + 2, sx - 1:sx + 2] += 220.0 * br
                b_acc[sy - 1:sy + 2, sx - 1:sx + 2] += 235.0 * br
                a_acc[sy - 1:sy + 2, sx - 1:sx + 2] = np.maximum(
                    a_acc[sy - 1:sy + 2, sx - 1:sx + 2], 0.90 * br
                )

        # 6. Floating 'VOICE · AUTO' label directly above the glowing mic orb
        lbl = self._get_label(label_text)
        if lbl is not None:
            lh, lw = lbl.shape[0], lbl.shape[1]
            lx0 = int(self.cx - lw // 2)
            ly0 = max(2, int(self.cy - 68))
            if lx0 >= 0 and lx0 + lw <= w and ly0 + lh <= h:
                la = lbl[:, :, 3] / 255.0
                r_acc[ly0:ly0 + lh, lx0:lx0 + lw] = r_acc[ly0:ly0 + lh, lx0:lx0 + lw] * (1.0 - la) + lbl[:, :, 0] * la
                g_acc[ly0:ly0 + lh, lx0:lx0 + lw] = g_acc[ly0:ly0 + lh, lx0:lx0 + lw] * (1.0 - la) + lbl[:, :, 1] * la
                b_acc[ly0:ly0 + lh, lx0:lx0 + lw] = b_acc[ly0:ly0 + lh, lx0:lx0 + lw] * (1.0 - la) + lbl[:, :, 2] * la
                a_acc[ly0:ly0 + lh, lx0:lx0 + lw] = np.maximum(a_acc[ly0:ly0 + lh, lx0:lx0 + lw], la)

        # Final premultiplied BGRA
        a_final = np.clip(a_acc * opacity, 0.0, 1.0)
        out_bgra[:, :, 0] = np.clip(b_acc * a_final, 0, 255).astype(np.uint8)
        out_bgra[:, :, 1] = np.clip(g_acc * a_final, 0, 255).astype(np.uint8)
        out_bgra[:, :, 2] = np.clip(r_acc * a_final, 0, 255).astype(np.uint8)
        out_bgra[:, :, 3] = np.clip(a_final * 255.0, 0, 255).astype(np.uint8)


class CrimsonAuroraHUD:
    """
    Unified 32-bit ARGB Win32 Overlay replacing the legacy Tkinter FlowBar.
    Attaches directly to WinSta0\\Default so it ALWAYS renders on the physical monitor.
    """

    def __init__(
        self,
        state_provider: Callable[[], dict],
        on_stop_click: Optional[Callable[[], None]] = None,
    ):
        self._state_provider = state_provider
        self._on_stop_click = on_stop_click
        self._stop_event = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._started = False

    def start(self) -> None:
        if os.name != "nt" or self._started:
            return
        self._started = True
        self._thread = threading.Thread(target=self._run, name="PhantomWaveRibbonHUD", daemon=True)
        self._thread.start()

    def run_blocking(self) -> None:
        """Run directly on the current thread (used as replacement for _run_flowbar_ui)."""
        if os.name != "nt":
            return
        self._started = True
        self._run()

    def stop(self) -> None:
        self._stop_event.set()

    def _run(self) -> None:
        try:
            # CRITICAL: Attach THIS thread to the visible interactive user desktop!
            attach_hud_thread_to_interactive_desktop()

            hinst = _kernel32.GetModuleHandleW(None)
            sw = int(_user32.GetSystemMetrics(SM_CXSCREEN) or 1920)
            sh = int(_user32.GetSystemMetrics(SM_CYSCREEN) or 1080)

            wave_w = sw
            wave_h = 200
            wave_x = 0
            wave_y = sh - wave_h

            def _wnd_proc(hwnd, msg, wparam, lparam):
                if msg == WM_MOUSEACTIVATE:
                    return MA_NOACTIVATE
                return _user32.DefWindowProcW(hwnd, msg, wparam, lparam)

            wnd_proc_cb = WNDPROC(_wnd_proc)
            cls_name = f"VOICEPhantomWaveHUD_{os.getpid()}_{threading.get_ident()}"

            wc = WNDCLASSEXW()
            wc.cbSize = ctypes.sizeof(WNDCLASSEXW)
            wc.lpfnWndProc = wnd_proc_cb
            wc.hInstance = hinst
            wc.lpszClassName = cls_name
            _user32.RegisterClassExW(ctypes.byref(wc))

            # Both windows are 100% click-through & zero focus stealing!
            layered_ex = (
                WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOPMOST | WS_EX_TOOLWINDOW
            )
            edge_hwnd = _user32.CreateWindowExW(
                layered_ex, cls_name, "VOICE Crimson Edge Aura", WS_POPUP,
                0, 0, sw, sh, None, None, hinst, None,
            )
            wave_hwnd = _user32.CreateWindowExW(
                layered_ex, cls_name, "VOICE Phantom Wave Ribbon", WS_POPUP,
                wave_x, wave_y, wave_w, wave_h, None, None, hinst, None,
            )

            if not edge_hwnd or not wave_hwnd:
                print(f"[PhantomHUD] CreateWindowExW failed (err={_kernel32.GetLastError()})", flush=True)
                return

            edge_dc, edge_bm, edge_old, edge_arr = _create_dib_surface(sw, sh)
            wave_dc, wave_bm, wave_old, wave_arr = _create_dib_surface(wave_w, wave_h)

            active_theme = str(self._state_provider().get("hud_theme", "crimson"))
            if active_theme not in HUD_THEMES:
                active_theme = "crimson"
            _render_edge_glow_bgra(sw, sh, edge_arr, active_theme)
            renderer = PhantomWaveRibbonRenderer(wave_w, wave_h)

            pt_zero = POINT(0, 0)
            edge_pos = POINT(0, 0)
            edge_size = SIZE(sw, sh)
            wave_pos = POINT(wave_x, wave_y)
            wave_size = SIZE(wave_w, wave_h)
            blend = BLENDFUNCTION(AC_SRC_OVER, 0, 255, AC_SRC_ALPHA)

            msg = MSG()
            edge_vis = False
            wave_vis = False
            opacity = 0.0
            smooth_energy = 0.14
            flash_until = 0.0
            last_status = "idle"
            t0 = time.perf_counter()

            lang_labels = {"auto": "AUTO", "mn": "MN", "en": "EN", "ja": "JA"}
            print(f"[PhantomHUD] Active on interactive desktop ({sw}x{sh}, bottom ribbon {wave_w}x{wave_h})", flush=True)

            while not self._stop_event.is_set():
                while _user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, PM_REMOVE):
                    _user32.TranslateMessage(ctypes.byref(msg))
                    _user32.DispatchMessageW(ctypes.byref(msg))

                st = self._state_provider()
                st["ui_alive"] = True
                st["ui_heartbeat"] = time.time()
                st["ui_error"] = ""

                # Live theme switching without restart!
                req_theme = str(st.get("hud_theme", "crimson"))
                if req_theme not in HUD_THEMES:
                    req_theme = "crimson"
                if req_theme != active_theme:
                    active_theme = req_theme
                    _render_edge_glow_bgra(sw, sh, edge_arr, active_theme)

                status = st.get("status", "idle")
                now = time.perf_counter()
                t = now - t0

                # Trigger 0.35s emerald completion flash on transition to success
                if status == "success" and last_status != "success":
                    flash_until = now + 0.35
                last_status = status

                is_rec = status == "recording"
                is_proc = status == "processing"
                in_flash = now < flash_until

                if is_rec or is_proc or in_flash:
                    opacity = min(1.0, opacity + 0.22)
                else:
                    opacity = max(0.0, opacity - 0.16)

                if opacity > 0.01:
                    if not edge_vis:
                        _user32.ShowWindow(edge_hwnd, SW_SHOWNOACTIVATE)
                        _user32.SetWindowPos(
                            edge_hwnd, HWND_TOPMOST, 0, 0, 0, 0,
                            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                        )
                        edge_vis = True
                    if not wave_vis:
                        _user32.ShowWindow(wave_hwnd, SW_SHOWNOACTIVATE)
                        _user32.SetWindowPos(
                            wave_hwnd, HWND_TOPMOST, 0, 0, 0, 0,
                            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                        )
                        wave_vis = True

                    levels = list(st.get("levels") or [6, 10, 14, 10, 6])
                    avg_lvl = sum(levels) / max(1, len(levels))
                    target_e = 0.25 if is_proc else max(0.10, min(1.0, (avg_lvl - 4.0) / 15.0))
                    smooth_energy += (target_e - smooth_energy) * 0.28

                    # 1. Full-screen 4-edge Crimson Aura (pulsing via SourceConstantAlpha, <0.1% CPU)
                    edge_alpha = int(
                        max(0, min(255, opacity * (185 + 55 * smooth_energy + 15 * math.sin(t * 3.0))))
                    )
                    if in_flash:
                        edge_alpha = int(edge_alpha * 0.35)
                    blend.SourceConstantAlpha = edge_alpha
                    _user32.UpdateLayeredWindow(
                        edge_hwnd, None, ctypes.byref(edge_pos), ctypes.byref(edge_size),
                        edge_dc, ctypes.byref(pt_zero), 0, ctypes.byref(blend), ULW_ALPHA,
                    )

                    # 2. Full-width Bottom Phantom Wave Ribbon + Glowing 48px Mic Orb + Label
                    cur_lang = lang_labels.get(st.get("language", "auto"), "AUTO")
                    if in_flash:
                        lbl_txt = "✓ БИЧИГДЛЭЭ"
                        em_mix = 1.0
                    elif is_proc:
                        lbl_txt = f"VOICE · ТАНЬЖ БАЙНА..."
                        em_mix = 0.0
                    else:
                        lbl_txt = f"VOICE · {cur_lang}"
                        em_mix = 0.0

                    renderer.render(
                        wave_arr, t, smooth_energy, levels, opacity,
                        label_text=lbl_txt, emerald_mix=em_mix, theme_name=active_theme,
                    )
                    blend.SourceConstantAlpha = 255
                    _user32.UpdateLayeredWindow(
                        wave_hwnd, None, ctypes.byref(wave_pos), ctypes.byref(wave_size),
                        wave_dc, ctypes.byref(pt_zero), 0, ctypes.byref(blend), ULW_ALPHA,
                    )
                    time.sleep(0.025)  # ~35-40 FPS smooth liquid animation
                else:
                    if edge_vis:
                        _user32.ShowWindow(edge_hwnd, SW_HIDE)
                        edge_vis = False

                    # Idle state: NO square box! Show whisper-thin 4px ruby breath line if visible
                    if st.get("visible", True):
                        if not wave_vis:
                            _user32.ShowWindow(wave_hwnd, SW_SHOWNOACTIVATE)
                            _user32.SetWindowPos(
                                wave_hwnd, HWND_TOPMOST, 0, 0, 0, 0,
                                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                            )
                            wave_vis = True
                        renderer.render_idle_line(wave_arr, t, theme_name=active_theme)
                        blend.SourceConstantAlpha = 255
                        _user32.UpdateLayeredWindow(
                            wave_hwnd, None, ctypes.byref(wave_pos), ctypes.byref(wave_size),
                            wave_dc, ctypes.byref(pt_zero), 0, ctypes.byref(blend), ULW_ALPHA,
                        )
                        time.sleep(0.08)
                    else:
                        if wave_vis:
                            _user32.ShowWindow(wave_hwnd, SW_HIDE)
                            wave_vis = False
                        time.sleep(0.12)

            _destroy_dib_surface(edge_dc, edge_bm, edge_old)
            _destroy_dib_surface(wave_dc, wave_bm, wave_old)
            _user32.DestroyWindow(edge_hwnd)
            _user32.DestroyWindow(wave_hwnd)
        except Exception as exc:
            import traceback
            print("[PhantomHUD] Overlay error:", exc, flush=True)
            traceback.print_exc()
