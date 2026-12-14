"""Parser tests on small hand-written pages shaped like the Wix markup.

    python3 -m unittest discover tests
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scraper"))
import scrape_wix  # noqa: E402


def comp(ident, inner):
    return f'<div id="comp-{ident}">{inner}</div>'


MENU = "".join([
    comp("a", '<h2 class="font_0">MENU</h2>'),
    comp("b", '<h2 class="font_2">ASK ABOUT OUR ROTATING</h2><h2 class="font_2">BEER &amp; BITE SPECIAL!</h2>'),
    comp("c", '<h2 class="font_2">ShareD plates</h2>'),
    comp("d", '<p class="font_7">WINGS ( 6 / 12 )</p><p class="font_7"><span>$12 / $23</span></p>'),
    comp("e", '<p class="font_7">Crispy wings.&nbsp;Add fries for $2.</p>'),
    comp("f", '<p class="font_7">HOUSE CUT FRIES</p><p class="font_7">$6 / $12</p>'),
    comp("g", '<p class="font_7">Crisp potatoes.</p>'),
    comp("h", '<h2 class="font_2">Main meals</h2>'),
    comp("i", '<p class="font_7">Served with fries.</p>'),
    comp("j", '<p class="font_7">DELUXE BURGER*</p><p class="font_7">$20</p>'),
    comp("k", '<p class="font_7">Wagyu beef patty with</p><p class="font_7"><b>garlic aioli</b></p><p class="font_7">, on a bun.</p>'),
    comp("l", '<p class="font_7">Add bacon for $2</p><p class="font_7">$2 beer cheese queso</p>'),
    comp("m", '<p class="font_7">*Consuming raw or undercooked meats may increase your risk.</p>'),
    comp("n", '<a href="https://example.com/menu.pdf">DOWNLOAD MENU</a>'),
    comp("o", '<h2 class="font_2">HAPPY HOUR MENU</h2>'),
    comp("p", '<p class="font_7">Monday - Thursday 2:00 PM - 5:00 PM</p>'),
    comp("q", '<h2 class="font_2">$6.00</h2><h2 class="font_2">APPS</h2>'),
    comp("r", '<p class="font_7">POPCORN CHICKEN</p><p class="font_7">HAND CUT FRIES</p>'),
    comp("s", '<h2 class="font_2">EAT UP! ORDER WITH US</h2>'),
])

TAPS = "".join([
    comp("a", '<h1 class="font_0">ON TAP</h1>'),
    comp("b", '<h2 class="font_2">FLAGSHIPS</h2>'),
    comp("c", '<h2 class="font_2">HAPPY TRAILS IPA</h2>'),
    comp("d", '<p class="font_8">Dank + Luscious</p><p class="font_8">6.7 % ABV</p><p class="font_8">65 IBUs</p><p class="font_8">Made in Montana.</p>'),
    comp("e", '<h2 class="font_2">SEASONAL</h2>'),
    comp("f", '<h2 class="font_2">PAYDIRT COFFEE STOUT</h2>'),
    comp("g", '<p class="font_8">5.7 % ABV 35 IBUs</p>'),
    comp("h", '<img src="https://static.wixstatic.com/media/abc~mv2.png/v1/fill/x.png" alt="Helena Montana Paydirt Stout">'),
    comp("i", '<h2 class="font_2">SEASONAL</h2>'),
    comp("j", '<h2 class="font_2">hidden lake helles</h2>'),
    comp("k", '<p class="font_8">5% ABV 19 IBUs</p>'),
    comp("l", '<h2 class="font_2">Wines &amp; Ciders</h2>'),
    comp("m", '<h2 class="font_2">dry creek chenin blanc</h2>'),
    comp("n", '<h2 class="font_2">EAT UP! ORDER WITH US</h2>'),
])


class MenuTest(unittest.TestCase):
    def setUp(self):
        self.menu = scrape_wix.parse_menu(MENU)

    def test_sections_and_items(self):
        self.assertEqual([s["name"] for s in self.menu["sections"]], ["Shared Plates", "Main Meals"])
        self.assertEqual([i["name"] for i in self.menu["sections"][0]["items"]],
                         ["Wings", "House Cut Fries"])

    def test_sizes_come_from_the_name_when_given(self):
        wings, fries = self.menu["sections"][0]["items"]
        self.assertEqual(wings["options"], [{"label": "6", "price": 12.0}, {"label": "12", "price": 23.0}])
        self.assertEqual([o["label"] for o in fries["options"]], ["Small", "Large"])
        self.assertEqual(wings["description"], "Crispy wings. Add fries for $2.")

    def test_inline_bold_is_joined_into_one_description(self):
        burger = self.menu["sections"][1]["items"][0]
        self.assertEqual(burger["description"], "Wagyu beef patty with garlic aioli, on a bun.")
        self.assertTrue(burger["advisory"])
        self.assertEqual(burger["price"], 20.0)

    def test_extras_are_not_mistaken_for_an_item(self):
        mains = self.menu["sections"][1]
        self.assertEqual(len(mains["items"]), 1)
        self.assertEqual(mains["footnotes"], ["Add bacon for $2", "$2 beer cheese queso"])
        self.assertEqual(mains["notes"], ["Served with fries."])
        self.assertEqual(len(self.menu["advisories"]), 1)

    def test_happy_hour_and_pdf(self):
        happy = self.menu["happyHour"]
        self.assertEqual(happy["deals"][0], {"deal": "$6.00", "what": "Apps",
                                             "items": ["Popcorn Chicken", "Hand Cut Fries"]})
        self.assertEqual(self.menu["pdf"], "https://example.com/menu.pdf")


class TapsTest(unittest.TestCase):
    def setUp(self):
        self.sections = scrape_wix.parse_taps(TAPS)["sections"]

    def test_stray_repeated_heading_is_ignored(self):
        self.assertEqual([s["name"] for s in self.sections], ["Flagships", "Seasonal", "Wines & Ciders"])
        self.assertEqual([b["name"] for b in self.sections[0]["items"]],
                         ["Happy Trails IPA", "Paydirt Coffee Stout"])

    def test_beer_numbers_notes_and_image(self):
        trails, paydirt = self.sections[0]["items"]
        self.assertEqual((trails["abv"], trails["ibu"], trails["notes"]), (6.7, 65, ["Dank", "Luscious"]))
        self.assertEqual(trails["details"], ["Made in Montana."])
        self.assertEqual(paydirt["image"], "abc~mv2.png")

    def test_wines_have_no_numbers(self):
        self.assertEqual(self.sections[2]["items"], [{"id": "dry-creek-chenin-blanc",
                                                      "name": "Dry Creek Chenin Blanc"}])


class GuardTest(unittest.TestCase):
    def test_a_thin_scrape_is_refused(self):
        problems = scrape_wix.validate(scrape_wix.parse_menu(MENU), scrape_wix.parse_taps(TAPS),
                                       {"events": []})
        self.assertIn("menu has only 3 items", problems)

    def test_menu_changes_are_reported(self):
        old = scrape_wix.parse_menu(MENU)
        new = scrape_wix.parse_menu(MENU.replace("$20", "$21").replace("HOUSE CUT FRIES", "TOTS"))
        self.assertEqual(scrape_wix.menu_changes(old, new),
                         ["added: Tots", "price: Deluxe Burger $20 -> $21", "removed: House Cut Fries"])


if __name__ == "__main__":
    unittest.main()
