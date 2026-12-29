PROBLEM = "Students across all years at our institution are required to complete Experiential Learning projects every semester, in addition to final-year capstone and thesis work. Over time this has produced a large volume of institutional project output. However, students have no systematic way to discover what has already been built. As a result, the same project ideas are repeated semester after semester, students miss opportunities to extend or improve upon prior work, and faculty reviewing proposals have no reliable method of identifying duplication. The knowledge exists within the institution but remains undiscoverable."
STUDY = {
    "phase": "Empathize",
    "participants": 149,
    "problem": PROBLEM,
    "findings": [
        ["Check previous work","85.2%",None], ["Search Difficulty Index","3.73/5",None],
        ["Report difficult or extremely difficult discovery","53.7%",None],
        ["Seniors or student networks","43.6%","sources"], ["Faculty memory","40.9%","sources"],
        ["College portals or Drive folders","36.2%","sources"], ["Libraries or departmental archives","30.9%","sources"],
        ["At least one project-selection problem","Approximately 87%",None],
        ["Late duplication discovery","38.3%","pain"], ["Project rejection due to similar work","33.6%","pain"],
        ["Cross-department blind spots","32.2%","pain"], ["Prefer extending previous work","85%",None],
        ["Centralized discovery rated very or extremely useful","Approximately 76%",None],
    ],
    "stakeholders":[
        ["Students", "Choose and develop EL, capstone, and thesis topics", "Search peers, faculty and available archives", "Fragmented records and late overlap", "Discover prior work early", "53.7% reported difficult or extremely difficult discovery", "Concept search and prior work comparison"],
        ["EL Guides & Faculty Coordinators","Review topic proposals","Draw on their recollection and inspect previous submissions","Conceptual overlap may be recognized late","Review comparable work early","38.3% of students reported late duplication discovery. Faculty validation is pending.","Attach source passages to review"],
        ["Capstone & Thesis Advisors","Supervise extended academic projects","Review proposals and earlier work","Evaluating project contribution across multiple archives","Assess the proposed contribution","85% of surveyed students prefer extending earlier work. Advisor validation is pending.","Show documented limitations and lineage"],
        ["Library & Department Archive Staff","Maintain institutional records","Search available holdings and directory metadata","Possible difficulty retrieving by concept","Retrieve work across titles and authors","Staff interviews are planned.","Index document contents and preserve source locations"],
    ],
    "why":["Students repeat project topics.","They may not know what already exists.",
           "They may not systematically check institutional archives.","Archives may be difficult to search conceptually.",
           "Archives store documents rather than interconnected knowledge.",
           "Institutional systems may have been designed for collection rather than retrieval.",
           "Potential structural root cause: Institutional knowledge-retrieval gap."],
    "questions":{
        "Students":["Tell me about how you chose your last EL project topic.","Walk me through what you actually did when deciding what to build.","Did you try to find out what past students had worked on? What happened?","Describe a time you discovered someone had already built something similar.","How do you currently find out what projects exist in your department?","What was the most difficult part of choosing a topic?","What alternatives have you tried when you couldn’t find information?"],
        "Faculty":["How do you currently identify repeated topics?","Describe a time you noticed duplication too late.","What signals do you rely on when reviewing proposals?"],
        "Library staff":["What happens when a student asks whether something has already been done?","Which systems or archives do you consult?","Where does the retrieval process break down?"]
    },
    "limitations":["Sampling limitations","Self-reporting bias","Representativeness uncertainty","Need for faculty validation","Need for usability testing","Need for retrieval evaluation"],
}
INSIGHTS = [
    {"feature":"Semantic discovery","evidence":"85.2% check prior work and 53.7% report difficult or extremely difficult discovery.",
     "need":"Find related work using topic descriptions.","hypothesis":"Concept-based retrieval may reduce search effort.",
     "validation":"Compare search success and task completion time against existing methods."},
    {"feature":"Similarity Lab","evidence":"38.3% discovered duplication after starting.",
     "need":"Spot potential overlap during proposal preparation.","hypothesis":"Evidence-backed comparison may surface related work earlier.",
     "validation":"Have faculty review matched passages for relevance and follow up during topic selection."},
    {"feature":"Extension Studio","evidence":"85% prefer extending earlier institutional projects.",
     "need":"Locate actionable prior limitations.","hypothesis":"Direct links to limitations may help students formulate extensions.",
     "validation":"Ask students to draft extensions and have faculty rate feasibility and contribution."},
]
