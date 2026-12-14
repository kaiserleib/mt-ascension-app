"""Read a server-rendered Wix page into text blocks.

Wix Studio pages arrive as HTML with every rich-text element inside a
component whose id starts with ``comp-``. One block here is one such
component: its tag (h2, p, a ...), its theme font class (font_2 is a section
heading on this site, font_7 body text) and its text fragments in order.
"""
from __future__ import annotations

import html
import json
import re
from dataclasses import dataclass, field
from html.parser import HTMLParser

BLOCK_TAGS = {"h1", "h2", "h3", "h4", "h5", "h6", "p", "li", "a", "button"}
VOID_TAGS = {"br", "img", "meta", "link", "input", "hr", "source", "wow-image"}
SKIP_TAGS = {"script", "style", "svg", "noscript"}
ZERO_WIDTH = dict.fromkeys(map(ord, "​‌‍﻿"), None)


@dataclass
class Block:
    tag: str
    font: str
    comp: str
    parts: list[str] = field(default_factory=list)
    href: str = ""

    @property
    def text(self) -> str:
        return tidy(" ".join(self.parts))


def tidy(text: str) -> str:
    text = html.unescape(text).replace("\xa0", " ").translate(ZERO_WIDTH)
    text = re.sub(r"\s+", " ", text).strip()
    return re.sub(r"\s+([,.;:!?])", r"\1", text)


class _Parser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[tuple[str, dict]] = []
        self.skip = 0
        self.blocks: list[Block] = []
        self.images: list[dict] = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in SKIP_TAGS:
            self.skip += 1
        if tag == "img":
            src = attrs.get("src") or ""
            media = re.search(r"static\.wixstatic\.com/media/([^/\"]+)", src)
            if media:
                self.images.append({"id": media.group(1), "alt": tidy(attrs.get("alt") or ""),
                                    "comp": self._comp()})
        if tag not in VOID_TAGS:
            self.stack.append((tag, attrs))

    def handle_endtag(self, tag):
        if tag in SKIP_TAGS:
            self.skip = max(0, self.skip - 1)
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                break

    def _comp(self) -> str:
        for _, attrs in reversed(self.stack):
            ident = attrs.get("id") or ""
            if ident.startswith("comp-"):
                return ident
        return ""

    def handle_data(self, data):
        text = tidy(data)
        if not text or self.skip:
            return
        tag, attrs = next(((t, a) for t, a in reversed(self.stack) if t in BLOCK_TAGS), ("", {}))
        font = next((c for c in (attrs.get("class") or "").split() if c.startswith("font_")), "")
        comp = self._comp()
        last = self.blocks[-1] if self.blocks else None
        if last and last.comp == comp and last.tag == tag and comp:
            last.parts.append(text)
        else:
            self.blocks.append(Block(tag, font, comp, [text], attrs.get("href") or ""))


def parse(page_html: str) -> tuple[list[Block], list[dict]]:
    parser = _Parser()
    parser.feed(page_html)
    return parser.blocks, parser.images


def links(page_html: str) -> list[tuple[str, str]]:
    """(text, href) for every anchor, in page order."""
    found = []
    for match in re.finditer(r'<a\b[^>]*href="([^"]+)"[^>]*>(.*?)</a>', page_html, re.S):
        text = tidy(re.sub(r"<[^>]+>", " ", match.group(2)))
        found.append((text, html.unescape(match.group(1))))
    return found


def warmup_data(page_html: str) -> dict:
    """The JSON Wix embeds for its apps (Wix Events keeps its list here)."""
    match = re.search(r'<script type="application/json" id="wix-warmup-data">(.*?)</script>',
                      page_html, re.S)
    return json.loads(match.group(1)) if match else {}
