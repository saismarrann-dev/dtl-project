import re

BRANCHES = ("CSE", "CI", "CD", "CY", "ECE", "ETE", "Chemical", "Civil", "Mechanical")
SUBJECTS = ("ADLD", "DTL", "DSA", "Main EL", "Material Science", "Bio-Inspired", "Environmental",
            "C PBL", "Python PBL", "Capstone", "Thesis", "Research Project", "Other")
SEMESTERS = tuple(range(1, 9))


def key(value):
    return re.sub(r"[^a-z0-9]", "", value.casefold())


def aliases(groups):
    return {key(alias): name for name, *names in groups for alias in (name, *names)}


BRANCH_ALIASES = aliases([
    ("CSE", "Computer Science", "Computer Science and Engineering", "Computer Science Engineering"),
    ("CI", "CSE AI ML", "CSE AIML", "Artificial Intelligence and Machine Learning",
     "Computer Science and Engineering (Artificial Intelligence and Machine Learning)"),
    ("CD", "CSE Data Science", "Data Science", "Computer Science and Engineering (Data Science)"),
    ("CY", "CSE Cyber Security", "Cybersecurity", "Cyber Security", "Computer Science and Engineering (Cyber Security)"),
    ("ECE", "Electronics", "Electronics and Communication Engineering", "Electronics and Communication"),
    ("ETE", "Electronics and Telecommunication Engineering", "Electronics and Telecommunication"),
    ("Chemical", "Chemical Engineering", "CHE"), ("Civil", "Civil Engineering", "CV"),
    ("Mechanical", "Mechanical Engineering", "ME"),
])
SUBJECT_ALIASES = aliases([
    *((name,) for name in SUBJECTS),
    ("ADLD", "Analog and Digital Logic Design", "Advanced Digital Logic Design"),
    ("DSA", "DSA PBL", "Data Structures and Algorithms", "Data Structures"),
    ("DTL", "Design Thinking", "Design Thinking Lab"), ("Main EL", "Experiential Learning", "EL"),
    ("Material Science", "Material EL", "Materials Science", "Material Science EL"),
    ("Bio-Inspired", "Bio-Inspired EL", "Bio Inspired Engineering", "Bio-Inspired Design"),
    ("Environmental", "Environmental Science", "Environmental Studies", "Environmental EL"),
    ("Other", "Others"),
])


def normalize_branch(value):
    return BRANCH_ALIASES.get(key(value), value.strip())


def normalize_subject(value):
    return SUBJECT_ALIASES.get(key(value), value.strip())


def semester_number(value):
    value = value.strip()
    number = re.search(r"\b([1-8])(?:st|nd|rd|th)?\b", value, re.I)
    if number:
        return int(number[1])
    roman = re.search(r"\b(VIII|VII|VI|IV|III|II|V|I)\b", value, re.I)
    if roman:
        return ("I", "II", "III", "IV", "V", "VI", "VII", "VIII").index(roman[1].upper()) + 1
    return None
