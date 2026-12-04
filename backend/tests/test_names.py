import unittest

from names import IB_NAME_LIMIT, display_name


class DisplayNameTests(unittest.TestCase):
    def test_title_case(self):
        self.assertEqual(display_name("BHP GROUP LTD", "BHP"), ("BHP Group Ltd", False))
        self.assertEqual(display_name("COCA-COLA CO/THE", "KO"), ("The Coca-Cola Co", False))
        self.assertEqual(display_name(None, "XYZ"), ("XYZ", False))

    def test_security_suffix_goes_in_brackets(self):
        self.assertEqual(display_name("RESMED INC-CDI", "RMD"), ("Resmed Inc (CDI)", False))
        self.assertEqual(display_name("SHELL PLC-ADR", "SHEL"), ("Shell PLC (ADR)", False))
        self.assertEqual(display_name("TAIWAN SEMICONDUCTOR-SP ADR", "TSM"), ("Taiwan Semiconductor (ADR)", False))
        self.assertEqual(display_name("BERKSHIRE HATHAWAY INC-CL B", "BRK B"),
                         ("Berkshire Hathaway Inc (Class B)", False))

    def test_cut_off_name_drops_the_suffix(self):
        name = "SPACE EXPLORATION TECHN-CL A"
        self.assertEqual(len(name), IB_NAME_LIMIT)
        self.assertEqual(display_name(name, "SPCX"), ("Space Exploration Techn", True))

    def test_cut_off_name_ends_without_a_hyphen_or_space(self):
        for end in ("-", " -", " "):
            name = "A" * (IB_NAME_LIMIT - len(end)) + end
            shown, truncated = display_name(name, "XYZ")
            self.assertTrue(truncated)
            self.assertEqual(shown, shown.rstrip(" -"), repr(end))

    def test_hyphenated_words_are_left_alone(self):
        self.assertEqual(display_name("JB HI-FI LTD", "JBH"), ("JB Hi-Fi Ltd", False))
        self.assertEqual(display_name("T-MOBILE US INC", "TMUS"), ("T-Mobile US Inc", False))


if __name__ == "__main__":
    unittest.main()
