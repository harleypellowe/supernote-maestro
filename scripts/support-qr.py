"""Draws the QR code for the Support screen, as assets/support-qr.png.

Needs the qrcode package with Pillow. The link is ISSUES in src/Support.tsx.
"""

import pathlib

import qrcode

URL = "https://github.com/harleypellowe/supernote-maestro/issues"
OUT = pathlib.Path(__file__).parent.parent / "assets" / "support-qr.png"

code = qrcode.QRCode(border=2, box_size=8, error_correction=qrcode.constants.ERROR_CORRECT_M)
code.add_data(URL)
code.make(fit=True)
# Pure black and white, without greys, for e-ink.
code.make_image(fill_color="black", back_color="white").convert("1").save(OUT, optimize=True)
print(OUT, code.version)
