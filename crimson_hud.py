"""
Crimson Aurora Full-Screen Edge Glow + Bottom Liquid Wave HUD for VOICE Desktop.

Uses native Win32 UpdateLayeredWindow (ULW_ALPHA, 32-bit premultiplied BGRA)
driven by vectorized NumPy buffers so there are zero extra dependencies:
  1. Full-screen click-through Crimson Edge Glow (WS_EX_TRANSPARENT | WS_EX_NOACTIVATE)
     that pulses smoothly with microphone RMS at <0.1% CPU.
  2. Bottom-screen silky flowing Crimson Aurora Wave + glowing Ruby Mic Orb +
     symmetrical audio equalizer bars + sparkling micro-particles.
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


if os.name == "nt":
    _user32 = ctypes.windll.user32
    _gdi32 = ctypes.windll.gdi32
    _kernel32 = ctypes.windll.kernel32

    WS_POPUP = 0x80000000
    WS_VISIBLE = 0x10000000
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

    WM_LBUTTONDOWN = 0x0201
    WM_MOUSEACTIVATE = 0x0021
    MA_NOACTIVATE = 3
    WM_DESTROY = 0x0002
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
            ("BlendOp", ctypes.c_byte),
            ("BlendFlags", ctypes.c_byte),
            ("SourceConstantAlpha", ctypes.c_byte),
            ("AlphaFormat", ctypes.c_byte),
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

    _kernel32.GetModuleHandleW.argtypes = [wintypes.LPCWSTR]
    _kernel32.GetModuleHandleW.restype = wintypes.HMODULE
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
    _gdi32.CreateCompatibleDC.argtypes = [wintypes.HDC]
    _gdi32.CreateCompatibleDC.restype = wintypes.HDC
    _gdi32.SelectObject.argtypes = [wintypes.HDC, wintypes.HGDIOBJ]
    _gdi32.SelectObject.restype = wintypes.HGDIOBJ
    _gdi32.DeleteObject.argtypes = [wintypes.HGDIOBJ]
    _gdi32.DeleteObject.restype = wintypes.BOOL
    _gdi32.DeleteDC.argtypes = [wintypes.HDC]
    _gdi32.DeleteDC.restype = wintypes.BOOL
    _user32.DefWindowProcW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    _user32.DefWindowProcW.restype = (
        ctypes.c_longlong if ctypes.sizeof(ctypes.c_void_p) == 8 else ctypes.c_long
    )
    _user32.UpdateLayeredWindow.argtypes = [
        wintypes.HWND,
        wintypes.HDC,
        ctypes.POINTER(POINT),
        ctypes.POINTER(SIZE),
        wintypes.HDC,
        ctypes.POINTER(POINT),
        wintypes.COLORREF,
        ctypes.POINTER(BLENDFUNCTION),
        wintypes.DWORD,
    ]
    _user32.UpdateLayeredWindow.restype = wintypes.BOOL
    _gdi32.CreateDIBSection.argtypes = [
        wintypes.HDC,
        ctypes.POINTER(BITMAPINFO),
        wintypes.UINT,
        ctypes.POINTER(ctypes.c_void_p),
        wintypes.HANDLE,
        wintypes.DWORD,
    ]
    _gdi32.CreateDIBSection.restype = wintypes.HBITMAP


def _create_dib_surface(width: int, height: int):
    """Create a 32-bit top-down BGRA DIBSection backed by a writable NumPy array."""
    screen_dc = _user32.GetDC(0)
    mem_dc = _gdi32.CreateCompatibleDC(screen_dc)
    bmi = BITMAPINFO()
    bmi.bmiHeader.biSize = ctypes.sizeof(BITMAPINFOHEADER)
    bmi.bmiHeader.biWidth = width
    bmi.bmiHeader.biHeight = -height  # top-down DIB
    bmi.bmiHeader.biPlanes = 1
    bmi.bmiHeader.biBitCount = 32
    bmi.bmiHeader.biCompression = 0  # BI_RGB

    bits_ptr = ctypes.c_void_p()
    hbm = _gdi32.CreateDIBSection(
        mem_dc, ctypes.byref(bmi), DIB_RGB_COLORS, ctypes.byref(bits_ptr), None, 0
    )
    old_bm = _gdi32.SelectObject(mem_dc, hbm)
    _user32.ReleaseDC(0, screen_dc)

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


def _render_edge_glow_bgra(width: int, height: int, out_bgra: np.ndarray) -> None:
    """
    Render a smooth, feathered full-screen crimson edge glow into a premultiplied BGRA buffer.
    Generated once on startup; animated via SourceConstantAlpha at <0.1% CPU.
    """
    # Compute smooth distance to nearest screen edge in pixels
    ys = np.arange(height, dtype=np.float32)[:, None]
    xs = np.arange(width, dtype=np.float32)[None, :]

    d_top = ys
    d_bottom = (height - 1) - ys
    d_left = xs
    d_right = (width - 1) - xs

    # Feather thickness: richer glow at bottom, sleek luminous rim on left/right/top
    g_top = np.clip(1.0 - d_top / 46.0, 0.0, 1.0) ** 2.6
    g_left = np.clip(1.0 - d_left / 48.0, 0.0, 1.0) ** 2.6
    g_right = np.clip(1.0 - d_right / 48.0, 0.0, 1.0) ** 2.6
    g_bot = np.clip(1.0 - d_bottom / 110.0, 0.0, 1.0) ** 2.1

    # Combine edges smoothly
    edge = np.maximum(np.maximum(g_top * 0.72, g_bot * 0.92), np.maximum(g_left * 0.76, g_right * 0.76))
    # Subtle corner boost for cinematic HUD frame feel
    corner = np.maximum(g_top, g_bot) * np.maximum(g_left, g_right)
    alpha = np.clip(edge * 0.78 + corner * 0.35, 0.0, 0.92)

    # Rich crimson-ruby color ramp (hot coral-pink at very outer edge -> deep ruby inward)
    hot = np.clip(edge ** 2.2, 0.0, 1.0)
    r = 225.0 + 30.0 * hot
    g = 22.0 + 68.0 * hot
    b = 58.0 + 52.0 * hot

    # Premultiplied BGRA
    out_bgra[:, :, 0] = np.clip(b * alpha, 0, 255).astype(np.uint8)
    out_bgra[:, :, 1] = np.clip(g * alpha, 0, 255).astype(np.uint8)
    out_bgra[:, :, 2] = np.clip(r * alpha, 0, 255).astype(np.uint8)
    out_bgra[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)


class _BottomAuroraRenderer:
    """
    Vectorized NumPy renderer for the Image-3 inspired Crimson Liquid Aurora Wave
    + Glowing Ruby Mic Orb + Symmetrical Reactive Waveform + Sparkle Particles.
    """

    def __init__(self, width: int, height: int):
        self.w = width
        self.h = height
        self.x = np.linspace(0.0, 1.0, width, dtype=np.float32)  # [W]
        self.y = np.arange(height, dtype=np.float32)[:, None]    # [H, 1]
        # Horizontal fade mask so left/right edges dissolve gracefully
        self.h_fade = np.maximum(0.0, np.sin(self.x * math.pi)) ** 0.35

        # Center coordinates for the glowing Ruby Mic Orb
        self.cx = width * 0.5
        self.cy = height - 42.0
        dx = np.arange(width, dtype=np.float32)[None, :] - self.cx
        dy = self.y - self.cy
        self.orb_dist = np.sqrt(dx * dx + dy * dy)

        # Precompute crisp white microphone icon mask inside the orb
        # Capsule head: rounded rect centered at (cx, cy - 4), half-width 4.5, half-height 7.5
        mic_head = (
            ((np.abs(dx) <= 4.3) & (dy >= -11.5) & (dy <= 1.5))
            | ((dx * dx + (dy + 11.5) ** 2) <= 4.3 ** 2)
            | ((dx * dx + (dy - 1.5) ** 2) <= 4.3 ** 2)
        )
        # U-shaped cradle arc around lower half of capsule
        cradle_r = np.sqrt(dx * dx + (dy - 1.0) ** 2)
        mic_cradle = (cradle_r >= 7.0) & (cradle_r <= 9.1) & (dy >= -1.0)
        # Vertical stem + horizontal base
        mic_stem = (np.abs(dx) <= 1.15) & (dy >= 8.2) & (dy <= 13.5)
        mic_base = (np.abs(dx) <= 5.5) & (dy >= 12.6) & (dy <= 14.6)
        self.mic_mask = (mic_head | mic_cradle | mic_stem | mic_base).astype(np.float32)

        # Precompute fixed sparkle star seeds
        rng = np.random.default_rng(42)
        self.num_sparks = 28
        self.spark_x = rng.uniform(0.06, 0.94, self.num_sparks).astype(np.float32)
        self.spark_y = rng.uniform(height * 0.34, height * 0.88, self.num_sparks).astype(np.float32)
        self.spark_phase = rng.uniform(0.0, math.tau, self.num_sparks).astype(np.float32)
        self.spark_speed = rng.uniform(1.4, 3.2, self.num_sparks).astype(np.float32)

        # Precompute base bottom mist
        self.base_mist = np.clip((self.y - height * 0.22) / (height * 0.78), 0.0, 1.0) ** 2.2

    def render(self, out_bgra: np.ndarray, t: float, energy: float, levels: list[int], opacity: float) -> None:
        h, w = self.h, self.w
        x = self.x
        y = self.y

        # Clamp energy [0.0 .. 1.0]
        e = max(0.0, min(1.0, energy))
        amp_scale = 1.0 + e * 1.15

        # 1. Soft crimson bottom mist
        mist = self.base_mist * (0.42 + 0.22 * e) * self.h_fade[None, :]
        r_acc = mist * 215.0
        g_acc = mist * 24.0
        b_acc = mist * 66.0
        a_acc = mist * 0.85

        # 2. Three silky overlapping flowing crimson/rose aurora ribbons
        waves = [
            # (base_y, amp, freq, speed, thickness, (R, G, B), strength)
            (h - 36.0, 18.0 * amp_scale, 2.2, 2.1, 14.0, (255.0, 42.0, 92.0), 0.72),
            (h - 28.0, 14.0 * amp_scale, 3.4, -2.8, 10.0, (255.0, 110.0, 152.0), 0.68),
            (h - 44.0, 22.0 * amp_scale, 1.5, 1.5, 22.0, (220.0, 18.0, 60.0), 0.50),
        ]
        for base_y, amp, freq, speed, thick, (cr, cg, cb), strength in waves:
            wy = base_y + amp * np.sin(x * math.tau * freq + t * speed) * np.sin(x * math.pi)
            dist = np.abs(y - wy[None, :])
            glow = np.exp(-0.5 * (dist / thick) ** 2) * self.h_fade[None, :] * strength
            core = np.exp(-0.5 * (dist / max(2.2, thick * 0.22)) ** 2) * self.h_fade[None, :] * (0.55 + 0.35 * e)
            r_acc += glow * cr + core * 255.0
            g_acc += glow * cg + core * 215.0
            b_acc += glow * cb + core * 228.0
            a_acc = np.maximum(a_acc, np.clip(glow + core * 0.85, 0.0, 1.0))

        # 3. Symmetrical horizontal audio waveform bars radiating left & right from the Mic Orb
        bar_count = 16
        bar_spacing = 8
        bar_half_w = 1.6
        # Interpolate levels across 16 bars
        lv = levels if levels else [6, 10, 14, 10, 6]
        for idx in range(bar_count):
            taper = max(0.18, 1.0 - (idx / float(bar_count)) ** 1.15)
            raw_lvl = lv[idx % len(lv)]
            wave_mod = 0.5 + 0.5 * math.sin(t * 9.0 + idx * 0.65)
            bar_h = max(3.0, min(26.0, (raw_lvl * 1.15 + wave_mod * 6.0 * (0.3 + e)) * taper))
            offset = 42 + idx * bar_spacing
            for sign in (-1, 1):
                bx = int(self.cx + sign * offset)
                if 2 <= bx < w - 2:
                    y0 = max(0, int(self.cy - bar_h))
                    y1 = min(h, int(self.cy + bar_h))
                    x0 = max(0, int(bx - bar_half_w))
                    x1 = min(w, int(bx + bar_half_w + 1))
                    bar_alpha = 0.85 * taper
                    r_acc[y0:y1, x0:x1] += 255.0 * bar_alpha
                    g_acc[y0:y1, x0:x1] += 185.0 * bar_alpha
                    b_acc[y0:y1, x0:x1] += 205.0 * bar_alpha
                    a_acc[y0:y1, x0:x1] = np.maximum(a_acc[y0:y1, x0:x1], bar_alpha)

        # 4. Luminous Glowing Ruby Mic Orb in center
        pulse_r = 25.0 + 3.5 * e + 1.5 * math.sin(t * 5.0)
        d = self.orb_dist
        # Outer crimson halo
        halo = np.exp(-0.5 * (d / (pulse_r * 1.35)) ** 2) * (0.78 + 0.22 * e)
        r_acc += halo * 255.0
        g_acc += halo * 38.0
        b_acc += halo * 78.0
        a_acc = np.maximum(a_acc, np.clip(halo, 0.0, 0.96))

        # Solid ruby glass orb body with soft anti-aliased edge
        orb_body = np.clip((pulse_r - d) * 0.75, 0.0, 1.0)
        # Bright rim ring around the orb
        orb_rim = np.exp(-0.5 * ((d - pulse_r) / 2.2) ** 2) * 0.95
        r_acc = r_acc * (1.0 - orb_body) + orb_body * (218.0 + 32.0 * e) + orb_rim * 255.0
        g_acc = g_acc * (1.0 - orb_body) + orb_body * (34.0 + 28.0 * e) + orb_rim * 175.0
        b_acc = b_acc * (1.0 - orb_body) + orb_body * (68.0 + 30.0 * e) + orb_rim * 195.0
        a_acc = np.maximum(a_acc, np.clip(orb_body * 0.96 + orb_rim, 0.0, 1.0))

        # Crisp white microphone glyph inside orb
        mm = self.mic_mask
        r_acc = r_acc * (1.0 - mm) + mm * 255.0
        g_acc = g_acc * (1.0 - mm) + mm * 250.0
        b_acc = b_acc * (1.0 - mm) + mm * 252.0
        a_acc = np.maximum(a_acc, mm)

        # 5. Subtle drifting crimson-white sparkle particles
        for i in range(self.num_sparks):
            twinkle = 0.5 + 0.5 * math.sin(t * float(self.spark_speed[i]) + float(self.spark_phase[i]))
            if twinkle < 0.35:
                continue
            sx = int((float(self.spark_x[i]) + 0.015 * math.sin(t * 0.7 + i)) * (w - 8)) + 4
            sy = int(float(self.spark_y[i]) - 6.0 * math.sin(t * 1.1 + i))
            if 2 <= sx < w - 2 and 2 <= sy < h - 2:
                br = (twinkle - 0.35) / 0.65
                r_acc[sy - 1:sy + 2, sx - 1:sx + 2] += 255.0 * br
                g_acc[sy - 1:sy + 2, sx - 1:sx + 2] += 210.0 * br
                b_acc[sy - 1:sy + 2, sx - 1:sx + 2] += 225.0 * br
                a_acc[sy - 1:sy + 2, sx - 1:sx + 2] = np.maximum(
                    a_acc[sy - 1:sy + 2, sx - 1:sx + 2], 0.85 * br
                )

        # Final premultiplied BGRA with master fade opacity
        a_final = np.clip(a_acc * opacity, 0.0, 1.0)
        out_bgra[:, :, 0] = np.clip(b_acc * a_final, 0, 255).astype(np.uint8)
        out_bgra[:, :, 1] = np.clip(g_acc * a_final, 0, 255).astype(np.uint8)
        out_bgra[:, :, 2] = np.clip(r_acc * a_final, 0, 255).astype(np.uint8)
        out_bgra[:, :, 3] = np.clip(a_final * 255.0, 0, 255).astype(np.uint8)


class CrimsonAuroraHUD:
    """
    Dedicated background thread managing:
      - Full-screen click-through Crimson Edge Glow overlay
      - Bottom-center Crimson Liquid Aurora Wave + Mic Orb overlay
    Automatically appears & pulses when state_provider()['status'] == 'recording',
    and smoothly fades out when recording stops.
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
        self._thread = threading.Thread(target=self._run, name="CrimsonAuroraHUD", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()

    def _run(self) -> None:
        try:
            hinst = _kernel32.GetModuleHandleW(None)
            sw = int(_user32.GetSystemMetrics(SM_CXSCREEN) or 1920)
            sh = int(_user32.GetSystemMetrics(SM_CYSCREEN) or 1080)

            wave_w = min(sw, 960)
            wave_h = 128
            wave_x = (sw - wave_w) // 2
            wave_y = sh - wave_h

            on_stop = self._on_stop_click

            def _wnd_proc(hwnd, msg, wparam, lparam):
                if msg == WM_MOUSEACTIVATE:
                    return MA_NOACTIVATE
                if msg == WM_LBUTTONDOWN:
                    if on_stop:
                        try:
                            on_stop()
                        except Exception:
                            pass
                    return 0
                return _user32.DefWindowProcW(hwnd, msg, wparam, lparam)

            wnd_proc_cb = WNDPROC(_wnd_proc)
            cls_name = f"VOICECrimsonAuroraHUD_{os.getpid()}"

            wc = WNDCLASSEXW()
            wc.cbSize = ctypes.sizeof(WNDCLASSEXW)
            wc.lpfnWndProc = wnd_proc_cb
            wc.hInstance = hinst
            wc.lpszClassName = cls_name
            _user32.RegisterClassExW(ctypes.byref(wc))

            # 1. Full-screen click-through crimson edge aura window
            edge_ex = WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOPMOST | WS_EX_TOOLWINDOW
            edge_hwnd = _user32.CreateWindowExW(
                edge_ex, cls_name, "VOICE Crimson Edge", WS_POPUP,
                0, 0, sw, sh, None, None, hinst, None,
            )

            # 2. Bottom liquid crimson aurora wave window (clickable to stop)
            wave_ex = WS_EX_LAYERED | WS_EX_NOACTIVATE | WS_EX_TOPMOST | WS_EX_TOOLWINDOW
            wave_hwnd = _user32.CreateWindowExW(
                wave_ex, cls_name, "VOICE Crimson Wave", WS_POPUP,
                wave_x, wave_y, wave_w, wave_h, None, None, hinst, None,
            )

            if not edge_hwnd or not wave_hwnd:
                return

            edge_dc, edge_bm, edge_old, edge_arr = _create_dib_surface(sw, sh)
            wave_dc, wave_bm, wave_old, wave_arr = _create_dib_surface(wave_w, wave_h)

            # Pre-render the full-screen crimson edge glow ONCE
            _render_edge_glow_bgra(sw, sh, edge_arr)
            wave_renderer = _BottomAuroraRenderer(wave_w, wave_h)

            pt_zero = POINT(0, 0)
            edge_pos = POINT(0, 0)
            edge_size = SIZE(sw, sh)
            wave_pos = POINT(wave_x, wave_y)
            wave_size = SIZE(wave_w, wave_h)
            blend = BLENDFUNCTION(AC_SRC_OVER, 0, 255, AC_SRC_ALPHA)

            msg = MSG()
            visible = False
            opacity = 0.0
            smooth_energy = 0.12
            t0 = time.perf_counter()

            while not self._stop_event.is_set():
                # Pump Win32 messages (clicks on bottom wave orb)
                while _user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, PM_REMOVE):
                    _user32.TranslateMessage(ctypes.byref(msg))
                    _user32.DispatchMessageW(ctypes.byref(msg))

                st = self._state_provider()
                is_rec = st.get("status") == "recording"

                if is_rec:
                    opacity = min(1.0, opacity + 0.18)
                else:
                    opacity = max(0.0, opacity - 0.16)

                if opacity > 0.01:
                    if not visible:
                        _user32.ShowWindow(edge_hwnd, SW_SHOWNOACTIVATE)
                        _user32.ShowWindow(wave_hwnd, SW_SHOWNOACTIVATE)
                        _user32.SetWindowPos(
                            edge_hwnd, HWND_TOPMOST, 0, 0, 0, 0,
                            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                        )
                        _user32.SetWindowPos(
                            wave_hwnd, HWND_TOPMOST, 0, 0, 0, 0,
                            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                        )
                        visible = True

                    t = time.perf_counter() - t0
                    levels = list(st.get("levels") or [6, 10, 14, 10, 6])
                    avg_lvl = sum(levels) / max(1, len(levels))
                    target_e = max(0.08, min(1.0, (avg_lvl - 4.0) / 16.0))
                    smooth_energy += (target_e - smooth_energy) * 0.28

                    # 1. Pulse full-screen crimson edge glow via SourceConstantAlpha (0.05ms!)
                    edge_alpha = int(max(0, min(255, opacity * (175 + 65 * smooth_energy + 15 * math.sin(t * 3.2)))))
                    blend.SourceConstantAlpha = edge_alpha
                    _user32.UpdateLayeredWindow(
                        edge_hwnd, None, ctypes.byref(edge_pos), ctypes.byref(edge_size),
                        edge_dc, ctypes.byref(pt_zero), 0, ctypes.byref(blend), ULW_ALPHA,
                    )

                    # 2. Render flowing crimson aurora wave + glowing mic orb + waveform
                    wave_renderer.render(wave_arr, t, smooth_energy, levels, opacity)
                    blend.SourceConstantAlpha = 255
                    _user32.UpdateLayeredWindow(
                        wave_hwnd, None, ctypes.byref(wave_pos), ctypes.byref(wave_size),
                        wave_dc, ctypes.byref(pt_zero), 0, ctypes.byref(blend), ULW_ALPHA,
                    )
                    time.sleep(0.032)  # ~30 FPS butter-smooth
                else:
                    if visible:
                        _user32.ShowWindow(edge_hwnd, SW_HIDE)
                        _user32.ShowWindow(wave_hwnd, SW_HIDE)
                        visible = False
                    time.sleep(0.08)

            _destroy_dib_surface(edge_dc, edge_bm, edge_old)
            _destroy_dib_surface(wave_dc, wave_bm, wave_old)
            _user32.DestroyWindow(edge_hwnd)
            _user32.DestroyWindow(wave_hwnd)
        except Exception as exc:
            print("[CrimsonHUD] Overlay error:", exc)
