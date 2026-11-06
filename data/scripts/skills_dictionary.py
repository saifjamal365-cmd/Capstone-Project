"""Known skills, so we only keep real skill names (not random words) from imported profiles.

Each entry: canonical name -> list of extra spellings people use.
Short or ambiguous names (C, R, Go) are only trusted inside a "Skills" section.
"""

TECH_SKILLS: dict[str, list[str]] = {
    # Programming languages
    "Python": [], "Java": [], "JavaScript": ["JS", "Java Script"], "TypeScript": ["TS"],
    "C": [], "C++": ["CPP"], "C#": ["C Sharp"], "R": [], "Go": ["Golang"], "Kotlin": [], "Swift": [],
    "Dart": [], "PHP": [], "Ruby": [], "Rust": [], "Scala": [], "MATLAB": [], "Bash": ["Shell Scripting"],
    "PowerShell": [], "Assembly": [], "SQL": [], "NoSQL": [], "Prolog": [], "Lisp": [],
    # Web
    "HTML": ["HTML5"], "CSS": ["CSS3"], "React": ["React.js", "ReactJS", "React JS"], "Next.js": ["NextJS"],
    "Angular": ["AngularJS"], "Vue.js": ["Vue", "VueJS"], "Node.js": ["NodeJS", "Node JS", "Node"],
    "Express.js": ["Express", "ExpressJS"], "Tailwind CSS": ["Tailwind"], "Bootstrap": [], "jQuery": [],
    "Django": [], "Flask": [], "FastAPI": [], "Laravel": [], "Spring Boot": ["Spring"], "ASP.NET": [".NET", "ASP.NET Core", "Dotnet"],
    "REST APIs": ["REST API", "RESTful APIs", "RESTful API", "REST"], "GraphQL": [], "WordPress": [], "Redux": [],
    # Mobile & games
    "Flutter": [], "React Native": [], "Android": ["Android Development"], "iOS": ["iOS Development"],
    "Unity": ["Unity3D"], "Unreal Engine": ["Unreal"], "Blender": [], "Godot": [],
    # Data & AI
    "Machine Learning": ["ML"], "Deep Learning": [], "Natural Language Processing": ["NLP"],
    "Computer Vision": [], "Data Analysis": ["Data Analytics"], "Data Visualization": [], "Data Science": [],
    "Data Mining": [], "Big Data": [], "Statistics": ["Statistical Analysis"], "Generative AI": ["GenAI", "Gen AI"],
    "Large Language Models": ["LLM", "LLMs"], "Reinforcement Learning": [], "Explainable AI": ["XAI"],
    "Pandas": [], "NumPy": [], "Scikit-learn": ["sklearn", "Scikit Learn"], "TensorFlow": [], "Keras": [],
    "PyTorch": [], "OpenCV": [], "XGBoost": [], "Matplotlib": [], "Seaborn": [], "Plotly": [],
    "Hugging Face": ["HuggingFace", "Transformers"], "LangChain": [], "YOLO": [], "Weka": [], "SPSS": [],
    "Power BI": ["PowerBI", "Microsoft Power BI"], "Tableau": [], "Excel": ["MS Excel", "Microsoft Excel", "Advanced Excel"],
    "Hadoop": [], "Apache Spark": ["Spark", "PySpark"], "Jupyter": ["Jupyter Notebook"], "Google Colab": ["Colab"],
    "RapidMiner": [], "Orange": [],
    # Databases
    "MySQL": [], "PostgreSQL": ["Postgres"], "MongoDB": [], "Oracle Database": ["Oracle", "Oracle SQL", "PL/SQL"],
    "SQL Server": ["MS SQL", "Microsoft SQL Server"], "SQLite": [], "Firebase": [], "Supabase": [], "Redis": [],
    # Cloud & DevOps
    "AWS": ["Amazon Web Services"], "Microsoft Azure": ["Azure"], "Google Cloud": ["GCP", "Google Cloud Platform"],
    "Docker": [], "Kubernetes": ["K8s"], "Git": [], "GitHub": [], "GitLab": [], "CI/CD": [], "Jenkins": [],
    "Linux": ["Ubuntu", "Linux Administration"], "Windows Server": [], "Terraform": [], "Ansible": [],
    # Networking & security
    "Networking": ["Computer Networks", "Network Administration"], "Cisco Packet Tracer": ["Packet Tracer"],
    "CCNA": [], "Wireshark": [], "Nmap": [], "Metasploit": [], "Burp Suite": [], "Kali Linux": [],
    "Penetration Testing": ["Pentesting", "Pen Testing"], "Ethical Hacking": [], "Vulnerability Assessment": [],
    "SIEM": [], "Splunk": [], "Wazuh": [], "QRadar": [], "Firewalls": ["Firewall", "FortiGate"],
    "Cryptography": [], "Digital Forensics": ["Forensics"], "Incident Response": [], "OSINT": [],
    "ISO 27001": [], "Malware Analysis": [], "Reverse Engineering": [], "SOC": ["Security Operations"],
    "Threat Intelligence": [], "Active Directory": [], "Cloud Security": [], "Network Security": [],
    "Web Application Security": ["Web Security", "OWASP"], "CTF": ["Capture The Flag"], "Snort": [],
    # Design
    "Figma": [], "Adobe XD": [], "Adobe Photoshop": ["Photoshop"], "Adobe Illustrator": ["Illustrator"],
    "Adobe Premiere Pro": ["Premiere Pro", "Premiere"], "Adobe After Effects": ["After Effects"], "Canva": [],
    "UI/UX Design": ["UI/UX", "UX Design", "UI Design", "User Experience"], "Wireframing": [], "Prototyping": [],
    # Engineering & hardware
    "Arduino": [], "Raspberry Pi": [], "IoT": ["Internet of Things"], "Embedded Systems": [], "PLC": [],
    "SCADA": [], "AutoCAD": [], "SolidWorks": [], "ANSYS": [], "Revit": [], "Simulink": [], "LabVIEW": [],
    "Proteus": [], "Multisim": [], "ETAP": [], "PVsyst": [], "Verilog": [], "VHDL": [], "Robotics": [],
    "Renewable Energy": ["Solar Energy"], "3D Printing": [], "CNC": [], "Fusion 360": [],
    # Tools & methods
    "Jira": [], "Trello": [], "Notion": [], "Postman": [], "Selenium": [], "Agile": [], "Scrum": [],
    "Project Management": [], "Software Testing": ["QA Testing", "Quality Assurance"], "UML": ["PlantUML"],
    "Object-Oriented Programming": ["OOP", "Object Oriented Programming"], "Data Structures": ["Data Structures and Algorithms", "DSA"],
    "Algorithms": [], "System Design": [], "Microsoft Office": ["MS Office", "Office 365"], "Power Automate": [],
    "SAP": [], "SEO": [], "Digital Marketing": [], "Visual Studio": [], "VS Code": ["Visual Studio Code"],
}

SOFT_SKILLS: dict[str, list[str]] = {
    "Communication": ["Communication Skills"], "Teamwork": ["Team Work", "Team Player", "Collaboration"],
    "Leadership": [], "Problem Solving": ["Problem-Solving"], "Time Management": [],
    "Critical Thinking": [], "Adaptability": ["Flexibility"], "Public Speaking": ["Presentation Skills", "Presenting"],
    "Creativity": [], "Attention to Detail": [], "Decision Making": ["Decision-Making"],
    "Research": ["Research Skills"], "Self-Learning": ["Fast Learner", "Fast Learning", "Quick Learner"],
    "Working Under Pressure": ["Ability to Work Under Pressure", "Work Under Pressure"],
    "Analytical Thinking": ["Analytical Skills"], "Organization": ["Organizational Skills"],
}

# Only trusted inside a Skills section (too easy to match by accident elsewhere).
AMBIGUOUS = {"C", "R", "Go", "Node", "Spark", "Orange", "Oracle", "REST", "Unity", "Forensics",
             "ML", "Express", "Spring", "Vue", "TS", "JS", "Premiere", "Illustrator", "Research",
             "Organization", "Leadership", "Creativity", "Agile", "Git", "SOC", "Transformers", "SAP"}

LANGUAGES = ["Arabic", "English", "French", "German", "Spanish", "Turkish", "Italian", "Russian",
             "Chinese", "Mandarin", "Japanese", "Korean", "Hebrew", "Persian", "Urdu", "Hindi",
             "Portuguese", "Dutch", "Swedish", "Greek", "Armenian", "Circassian", "Chechen"]

LANGUAGE_LEVELS = ["native", "mother tongue", "bilingual", "fluent", "proficient", "professional",
                   "advanced", "upper intermediate", "intermediate", "conversational", "good",
                   "basic", "beginner", "elementary"]
