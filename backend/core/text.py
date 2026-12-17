_HANGUL_FIRST = 0xAC00
_HANGUL_LAST = 0xD7A3

_DIGIT_BATCHIM = {"0": True, "1": True, "3": True, "6": True, "7": True, "8": True,
                  "2": False, "4": False, "5": False, "9": False}


def has_batchim(word: str) -> bool:
    if not word:
        return False
    last = word[-1]
    if _HANGUL_FIRST <= ord(last) <= _HANGUL_LAST:
        return (ord(last) - _HANGUL_FIRST) % 28 != 0
    return _DIGIT_BATCHIM.get(last, False)


_DIGIT_RIEUL = {"1", "7", "8"}


def ends_with_rieul(word: str) -> bool:
    if not word:
        return False
    last = word[-1]
    if _HANGUL_FIRST <= ord(last) <= _HANGUL_LAST:
        return (ord(last) - _HANGUL_FIRST) % 28 == 8
    return last in _DIGIT_RIEUL


def josa(word: str, pair: str) -> str:
    with_batchim, without = pair.split("/")
    if with_batchim == "으로" and ends_with_rieul(word):
        return without
    return with_batchim if has_batchim(word) else without
