"""Proves the mentor engine ranks sensibly, explains itself and respects privacy.
Run: backend/ai-service/.venv/Scripts/python -m pytest -q backend/ai-service/tests"""
from datetime import date

from app.matching import Experience, Person, current_role, public_view, similarity, suggest, suggest_mentees, suggest_mentors

TODAY = date(2026, 11, 13)

student = Person(
    id="s", full_name="Sara Student", stage="student", major="Data Science and Artificial Intelligence",
    skills=["Python", "SQL", "Machine Learning"], career_goal="Become a data scientist in fintech",
    target_roles=["Data Scientist"], projects=["Fraud detection with machine learning"],
)
data_scientist = Person(
    id="g1", full_name="Ali Data", stage="graduate", major="Data Science and Artificial Intelligence",
    graduation_year=2024, open_to_mentor=True, joined=True, skills=["Python", "SQL", "Machine Learning", "Pandas"],
    headline="Data Scientist at Arab Bank",
    experiences=[Experience("Data Scientist", "job", date(2024, 9, 1), None, "Arab Bank")],
)
civil_engineer = Person(
    id="g2", full_name="Omar Site", stage="graduate", major="Civil Engineering", graduation_year=2015,
    skills=["AutoCAD", "Revit"], headline="Site Engineer",
    experiences=[Experience("Site Engineer", "job", date(2016, 1, 1), None, "Build Co")],
)
ml_intern = Person(
    id="i1", full_name="Lina Intern", stage="intern", major="Computer Science",
    skills=["Python", "Machine Learning"], headline="Machine learning intern",
    experiences=[Experience("Machine Learning Intern", "internship", date(2026, 7, 1), None, "Zain")],
)
other_student = Person(id="s2", full_name="Second Student", stage="student", major="Data Science and Artificial Intelligence",
                       skills=["Python"])
PEOPLE = [student, data_scientist, civil_engineer, ml_intern, other_student]


def test_best_mentor_first_with_reasons():
    matches = suggest_mentors(student, PEOPLE, today=TODAY)
    assert matches[0].id == "g1"
    # the intern shares 2 skills; the text match only repeats those skills, so it adds nothing: 2 < 3 points
    assert "i1" not in [m.id for m in matches]
    best = matches[0]
    assert best.reasons[0] == "Works in the role you are aiming for"
    assert any(r.startswith("3 shared skills") for r in best.reasons)
    assert "Open to mentoring" in best.reasons and "Works at Arab Bank" in best.reasons
    assert "Similar background: data scientist" in best.reasons   # new words, not the shared skills


def test_unrelated_people_and_other_students_are_not_suggested():
    ids = {m.id for m in suggest_mentors(student, PEOPLE, today=TODAY)}
    assert "g2" not in ids          # different field, nothing in common
    assert "s2" not in ids          # students are not mentors
    assert "s" not in ids           # never yourself


def test_every_suggestion_has_enough_points_and_a_reason():
    for m in suggest_mentors(student, PEOPLE, today=TODAY):
        assert m.score >= 3 and m.reasons


def test_text_similarity_prefers_the_same_field():
    sims, terms = similarity("python machine learning fraud detection",
                             ["machine learning python pandas", "autocad revit site engineer"])
    assert sims[0] > 0.2 and sims[1] == 0
    assert "machine learning" in terms[0]


def test_similar_background_reason_names_new_words_not_shared_skills():
    matches = suggest_mentors(student, PEOPLE, today=TODAY)
    reasons = [r for m in matches for r in m.reasons if r.startswith("Similar background")]
    for r in reasons:
        assert "python" not in r.lower().split(": ")[1].split(", ")


def test_restricted_profile_details_are_not_used():
    hidden = Person(**{**data_scientist.__dict__, "id": "g3", "full_name": "Hidden Grad", "restricted": True})
    view = public_view(hidden)
    assert view.skills == [] and view.experiences == [] and view.projects == []
    match = next(m for m in suggest_mentors(student, [student, hidden], today=TODAY))
    assert not any("shared skill" in r or "Works at" in r for r in match.reasons)
    # the headline is public, so a match on its words is allowed; nothing else is used
    for r in match.reasons:
        if r.startswith("Similar"):
            assert all(w in hidden.headline.lower() for w in r.split(": ")[1].split(", "))


def test_graduates_get_students_to_help_seekers_get_extra_points():
    grad = Person(**{**data_scientist.__dict__, "mentor_topics": ["Interviews"]})
    seeker = Person(id="s3", full_name="Asking Student", stage="student", major="Data Science and Artificial Intelligence",
                    seeking_mentor=True, mentor_topics=["Interviews"], skills=["Python"])
    direction, matches = suggest(grad, [grad, seeker, student, civil_engineer])
    assert direction == "mentees"
    seeker_match = next(m for m in matches if m.id == "s3")
    assert seeker_match.reasons[0] == "Looking for a mentor"
    assert "Wants help with interviews" in seeker_match.reasons
    quiet = Person(**{**seeker.__dict__, "id": "s4", "full_name": "Quiet Student", "seeking_mentor": False})
    scores = {m.id: m.score for m in suggest_mentees(grad, [grad, seeker, quiet])}
    assert scores["s3"] == scores["s4"] + 3
    assert all(m.id not in ("g2", "g1") for m in suggest_mentees(grad, PEOPLE))


def test_current_role_ignores_ended_jobs_and_volunteering():
    p = Person(id="x", full_name="X", stage="graduate", experiences=[
        Experience("Old job", "job", date(2020, 1, 1), date(2021, 1, 1), "A"),
        Experience("Volunteer", "volunteer", date(2025, 1, 1), None, "B"),
        Experience("New job", "job", date(2024, 1, 1), None, "C"),
    ])
    assert current_role(p).title == "New job"


def test_empty_profiles_do_not_crash():
    blank = Person(id="b", full_name="Blank", stage="student")
    assert suggest_mentors(blank, [blank, Person(id="g", full_name="G", stage="graduate")]) == []


def test_two_word_terms_stay_inside_one_skill_or_title():
    from app.matching import terms_of
    terms = terms_of("statistics\ntableau\ndata analyst at zain jordan\ndata scientist | machine learning engineer\nnode.js / c++")
    assert "data analyst" in terms and "machine learning" in terms and "node.js" in terms and "c++" in terms
    assert "statistics tableau" not in terms          # two different skills
    assert "analyst zain" not in terms                # "at" stood between them
    assert "scientist machine" not in terms           # two parts of a headline


def test_path_to_goal_role_names_still_match_the_mentor_rule():
    s = Person(**{**student.__dict__, "target_roles": ["Data Scientist / AI Engineer"], "career_goal": None})
    assert suggest_mentors(s, PEOPLE, today=TODAY)[0].reasons[0] == "Works in the role you are aiming for"
