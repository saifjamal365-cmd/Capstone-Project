"""Proves the career insights are correct and never show a group smaller than 5 people.
Run: backend/ai-service/.venv/Scripts/python -m pytest -q backend/ai-service/tests"""
from datetime import date

from app.insights import MIN_GROUP, OTHER, build, company_key, is_student_activity, job_field
from app.matching import Experience, Person

TODAY = date(2026, 11, 28)
DS = "Data Science and Artificial Intelligence"
CYBER = "Cyber Security"


def grad(i, major, year, title, company, start, end=None, skills=(), **kw):
    exps = [Experience(title, "job", start, end, company)] if title else []
    return Person(id=f"{major[:2]}{i}", full_name=f"P{i}", stage="graduate", major=major, graduation_year=year,
                  skills=list(skills), experiences=exps, **kw)


def population():
    people = []
    # 8 DS&AI graduates of 2024 working as data people; 6 of them at "Zain Jordan" / "Zain"
    for i in range(8):
        company = ("Zain Jordan" if i % 2 else "Zain") if i < 6 else f"Startup {i}"
        people.append(grad(i, DS, 2024, "Data Analyst", company, date(2024, 7 + i % 4, 1),
                           skills=["Python", "SQL", "Power BI" if i < 4 else "Tableau", "Teamwork"]))
    # 5 DS&AI graduates working as software developers (each at a different company)
    for i in range(8, 13):
        people.append(grad(i, DS, 2023, "Software Developer", f"Soft {i}", date(2024, 1, 1), skills=["Python", "React", "Teamwork"]))
    # 2 DS&AI graduates in odd jobs: too few for their own field, so they are hidden in "Other"
    people.append(grad(13, DS, 2023, "Sales Executive", "Shop A", date(2023, 9, 1)))
    people.append(grad(14, DS, 2023, "Marketing Officer", "Shop B", date(2023, 9, 1)))
    # 3 Cyber graduates only: the major is too small to show by itself
    for i in range(3):
        people.append(grad(i, CYBER, 2025, "SOC Analyst", "Bank X", date(2025, 8, 1), skills=["Linux", "Teamwork"]))
    return people


def numbers_in(block):
    """Every group size shown in a block."""
    sizes = [r["n"] for r in block["fields"]["rows"]]
    if block["time_to_job"]:
        sizes.append(block["time_to_job"]["n"])
    if block["internship_to_job"]:
        sizes.append(block["internship_to_job"]["interns"])
    return sizes


def test_job_fields_first_match_wins():
    assert job_field("Data Engineer") == "Data & AI"
    assert job_field("Security Engineer") == "Cyber security"
    assert job_field("Machine Learning Engineer") == "Data & AI"
    assert job_field("Full Stack Developer") == "Software"
    assert job_field("Network Engineer") == "IT, networks & cloud"
    assert job_field("Renewable Energy Engineer") == "Engineering & energy"
    assert job_field("Teaching Assistant") == "Teaching & research"
    assert job_field("AI Researcher") == "Data & AI"
    assert job_field("Founder & CEO") == "Founders & startups"
    assert job_field("Information Technology Officer") == "IT, networks & cloud"
    assert job_field("MEP Project Manager") == "Engineering & energy"
    assert job_field("Sales Manager") == "Business & management"
    assert job_field("Barista") == OTHER


def test_company_names_are_merged():
    assert company_key("Zain Jordan") == company_key("Zain") == company_key("ZAIN")
    assert company_key("Al Hussein Technical University (HTU)") == company_key("HTU") == "htu"
    assert company_key("Al-Hussain Technical University") == company_key("Al Hussein Bin Abdullah Technical University") == "htu"
    assert is_student_activity("HTU Racing") and is_student_activity("Data Science Club – HTU")
    assert is_student_activity("AIESEC in Jordan") and not is_student_activity("Zain Jordan")
    assert is_student_activity("NASA International Space Apps Challenge") and is_student_activity("JOSA Competitions")
    assert company_key("RIFAD | رفاد") == "rifad"
    assert company_key("  ") is None


def test_no_group_smaller_than_five_is_shown():
    members, admin = build(population(), TODAY)
    blocks = [members["all"], *members["by_major"].values()]
    for block in blocks:
        assert all(n >= MIN_GROUP for n in numbers_in(block))
    for field in members["skills_by_field"]:
        assert field["n"] >= MIN_GROUP
    for row in admin["outcomes_by_year"]:
        assert row["n"] >= MIN_GROUP
    assert CYBER not in members["by_major"]           # only 3 graduates


def test_small_fields_go_to_other_and_other_needs_five_too():
    members, _ = build(population(), TODAY)
    ds = members["by_major"][DS]["fields"]
    names = [r["field"] for r in ds["rows"]]
    assert names == ["Data & AI", "Software"]          # sales + marketing (2 people) are not shown at all
    assert ds["n"] == 15 and ds["rows"][0]["n"] == 8
    # across all majors the 3 SOC analysts + 2 odd jobs make 5: enough for "Other" but not for "Cyber security"
    every = [r["field"] for r in members["all"]["fields"]["rows"]]
    assert "Cyber security" not in every and OTHER in every


def test_companies_most_common_first_names_only():
    members, _ = build(population(), TODAY)
    jobs = members["all"]["companies"]["jobs"]
    # Zain (6 people, two spellings merged) first, then Bank X (3), then the single-person companies A-Z
    assert jobs[0] in ("Zain", "Zain Jordan") and jobs[1] == "Bank X"
    assert jobs[2:] == sorted(jobs[2:], key=str.lower) and "Shop A" in jobs and "Soft 8" in jobs
    assert len(jobs) == 2 + 2 + 5 + 2                 # Zain, Bank X, 2 startups, 5 software firms, 2 shops
    assert all(isinstance(c, str) for c in jobs)      # names only, never counts
    assert members["all"]["companies"]["internships"] == []
    assert "Bank X" not in members["by_major"][DS]["companies"]["jobs"]   # per major: only that major's companies


def test_internship_companies_are_listed_apart():
    people = [Person(id=f"i{i}", full_name="I", stage="student", major=DS, experiences=[
        Experience("Data Intern", "internship", date(2025, 6, 1), date(2025, 9, 1), "Orange Jordan"),
        Experience("Trainee", "apprenticeship", date(2025, 1, 1), date(2025, 3, 1), "Aspire")]) for i in range(2)]
    c = build(people, TODAY)[0]["all"]["companies"]
    assert c == {"jobs": [], "internships": ["Aspire", "Orange Jordan"]}


def test_student_clubs_are_not_jobs_or_employers():
    people = population()
    for p in people[:6]:   # six data analysts are also club presidents
        p.experiences.append(Experience("President", "job", date(2022, 1, 1), None, "Data Science Club - HTU"))
    members, admin = build(people, TODAY)
    assert "Data Science Club - HTU" not in members["all"]["companies"]["jobs"]
    assert members["by_major"][DS]["fields"]["rows"][0] == {"field": "Data & AI", "n": 8, "share": round(8 / 15, 3)}
    assert admin["quality"]["student_activities"] == 6


def test_where_people_intern_by_field():
    people = [Person(id=f"d{i}", full_name="D", stage="student", major=DS, experiences=[
        Experience("Software Intern", "internship", date(2024, 6, 1), date(2024, 8, 1), "A"),
        Experience("Data Science Intern", "internship", date(2025, 6, 1), None, "B")]) for i in range(5)]
    people += [Person(id=f"c{i}", full_name="C", stage="intern", major=CYBER, experiences=[
        Experience("SOC Intern", "internship", date(2025, 6, 1), None, "C")]) for i in range(2)]
    f = build(people, TODAY)[0]["all"]["intern_fields"]
    assert f["n"] == 7                                 # one internship per person: the latest
    assert f["rows"] == [{"field": "Data & AI", "n": 5, "share": round(5 / 7, 3)}]   # 2 cyber interns: too few


def test_time_to_first_job():
    members, _ = build(population(), TODAY)
    t = members["by_major"][DS]["time_to_job"]
    # 2024 grads (1 July 2024): started Jul, Aug, Sep, Oct -> 0,1,2,3 months (twice each)
    # 2023 grads: software devs Jan 2024 -> 6 months (x5); sales/marketing Sep 2023 -> 2 months (x2)
    assert t["n"] == 15 and t["graduates"] == 15
    assert t["median_months"] == 2
    assert t["by_graduation"] == round(2 / 15, 3)
    assert t["within_6"] == 1.0


def test_jobs_long_before_graduation_do_not_count_as_first_job():
    people = [grad(i, DS, 2025, "Data Analyst", "A", date(2022, 1, 1)) for i in range(5)]
    for p in people:
        p.experiences.append(Experience("Data Scientist", "job", date(2026, 1, 1), None, "B"))
    t = build(people, TODAY)[0]["all"]["time_to_job"]
    assert t["median_months"] == 6                    # Jan 2026 after a July 2025 graduation


def test_top_skills_and_lift():
    members, _ = build(population(), TODAY)
    data = next(f for f in members["skills_by_field"] if f["field"] == "Data & AI")
    skills = {s["skill"]: s for s in data["skills"]}
    assert skills["SQL"]["share"] == 1.0 and skills["SQL"]["lift"] > 1.2
    assert "Teamwork" not in skills                           # everyone lists it, so it says nothing about data jobs
    assert skills["SQL"]["lift"] > skills["Python"]["lift"]   # Python is common everywhere, SQL is special to data jobs
    assert "Power BI" in skills and "Tableau" in skills       # 4 people each (>= 3)
    assert "Linux" not in skills
    assert all(s["lift"] >= 1.2 for f in members["skills_by_field"] for s in f["skills"])


def test_internship_to_job():
    people = []
    for i in range(6):
        p = Person(id=f"i{i}", full_name=f"I{i}", stage="graduate", major=DS, experiences=[
            Experience("Data Intern", "internship", date(2024, 6, 1), date(2024, 9, 1), "Zain")])
        if i < 5:   # 5 of 6 got a job at the same company afterwards
            p.experiences.append(Experience("Data Analyst", "job", date(2024, 10, 1), None, "Zain Jordan"))
        people.append(p)
    r = build(people, TODAY)[0]["all"]["internship_to_job"]
    assert r == {"interns": 6, "got_job": round(5 / 6, 3), "same_company": round(5 / 6, 3)}


def test_restricted_profiles_add_only_their_basics():
    people = population()
    hidden = [grad(100 + i, DS, 2024, "Cyber Security Engineer", "Secret Co", date(2024, 8, 1),
                   skills=["Kali Linux"], restricted=True) for i in range(6)]
    members, admin = build(people + hidden, TODAY)
    assert members["all"]["graduates"] == len(people) + 6            # counted as graduates
    assert "Secret Co" not in members["all"]["companies"]["jobs"]    # but their jobs are not used
    assert all(f["field"] != "Cyber security" for f in members["all"]["fields"]["rows"])
    assert admin["quality"]["restricted"] == 6


def test_outcomes_by_year_merges_small_years():
    people = population()
    people += [Person(id=f"n{i}", full_name="N", stage="graduate", major=DS, graduation_year=2022) for i in range(2)]
    rows = build(people, TODAY)[1]["outcomes_by_year"]
    years = [r["year"] for r in rows]
    assert years == ["2023", "2024", "Other years"]                  # 2025 (3) + 2022 (2) = 5
    other = rows[-1]
    assert other["n"] == 5 and other["current_job"] == 3 and other["none_listed"] == 2


def test_members_view_has_no_admin_sections():
    members, admin = build(population(), TODAY)
    assert "quality" not in members and "outcomes_by_year" not in members
    assert admin["quality"]["profiles"] == len(population())


def test_empty_data_does_not_crash():
    members, admin = build([], TODAY)
    assert members["all"]["fields"]["rows"] == [] and members["by_major"] == {} and admin["outcomes_by_year"] == []


# ---------- Path to your goal ----------

def test_job_titles_map_to_target_roles():
    from app.insights import role_of
    assert role_of("Data Scientist") == ["data-scientist"]
    assert "data-scientist" in role_of("AI Engineer") and "data-analyst" in role_of("Business Intelligence Analyst")
    assert role_of("SOC Analyst") == ["cybersecurity"]
    assert role_of("Full Stack Developer") == ["software-engineer"]
    assert role_of("Barista") == []


def test_role_skills_with_the_gap_rules():
    people = []
    for i in range(6):   # 6 data scientists: all Python + SQL + Teamwork, 4 with PyTorch
        people.append(grad(i, DS, 2024, "Data Scientist", f"Co {i}", date(2024, 9, 1),
                           skills=["Python", "SQL", "Teamwork"] + (["PyTorch"] if i < 4 else [])))
    for i in range(10, 16):   # 6 developers: all Python + Teamwork + React
        people.append(grad(i, DS, 2024, "Software Developer", f"Dev {i}", date(2024, 9, 1), skills=["Python", "Teamwork", "React"]))
    roles = {r["id"]: r for r in build(people, TODAY)[0]["roles"]}
    ds = roles["data-scientist"]
    names = [s["skill"] for s in ds["skills"]]
    assert ds["n"] == 6 and names[:2] == ["Python", "SQL"] and "PyTorch" in names
    assert "Teamwork" not in names                      # soft skills are left out of the gap
    assert next(s for s in ds["skills"] if s["skill"] == "Python")["lift"] == 1.0   # kept: 100% of the role list it
    assert roles["cybersecurity"]["n"] is None and roles["cybersecurity"]["skills"] == []   # nobody: not enough data
    assert all(r["pattern"] for r in roles.values())   # the website reuses the same patterns


def test_small_roles_show_no_count():
    people = [grad(i, DS, 2024, "Data Engineer", "X", date(2024, 9, 1), skills=["SQL", "Spark", "Airflow"]) for i in range(4)]
    de = next(r for r in build(people, TODAY)[0]["roles"] if r["id"] == "data-engineer")
    assert de["n"] is None and de["skills"] == []      # 4 people: not even the count is shown
