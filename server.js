const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const rateLimit = require("express-rate-limit");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

// Render and other reverse-proxy hosts terminate HTTPS before forwarding requests.
if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);

const databasePath = process.env.DB_PATH || path.join(__dirname, "hospynex.db");
const db = new Database(databasePath);

db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    department TEXT DEFAULT 'Administration',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS hospital_stats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    metric TEXT NOT NULL,
    value TEXT NOT NULL,
    detail TEXT,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_code TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    gender TEXT NOT NULL CHECK (gender IN ('Male','Female','Other')),
    date_of_birth TEXT,
    phone TEXT NOT NULL,
    email TEXT,
    blood_group TEXT,
    address TEXT,
    emergency_contact TEXT,
    admission_status TEXT NOT NULL DEFAULT 'Outpatient'
      CHECK (admission_status IN ('Outpatient','Admitted','Discharged')),
    medical_history TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_patients_name ON patients(full_name);
  CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients(phone);
  CREATE INDEX IF NOT EXISTS idx_patients_status ON patients(admission_status);
`);

const userCount = db.prepare("SELECT COUNT(*) AS count FROM users").get().count;
if (userCount === 0) {
  const hash = bcrypt.hashSync("Hospynex@123", 12);
  db.prepare(`
    INSERT INTO users (name, email, password_hash, role, department)
    VALUES (?, ?, ?, ?, ?)
  `).run("System Administrator", "admin@hospynex.com", hash, "Super Admin", "Administration");
}

const statCount = db.prepare("SELECT COUNT(*) AS count FROM hospital_stats").get().count;
if (statCount === 0) {
  const insert = db.prepare("INSERT INTO hospital_stats (metric, value, detail) VALUES (?, ?, ?)");
  const seed = db.transaction(() => {
    insert.run("Total Patients Today", "248", "27 waiting · 38 in consultation · 183 completed");
    insert.run("Today's Total Income", "৳85,500", "Consultation, laboratory and other services");
    insert.run("Total Medicine Stock", "1,250", "145 available · 12 low stock · 3 out of stock");
    insert.run("Available Beds", "14 / 60", "46 occupied · 2 cleaning · 12 reserved");
    insert.run("Available Doctors", "12 / 20", "12 available · 5 in consultation · 3 off duty");
    insert.run("Active Ambulances", "3 / 5", "2 available · 2 on duty · 1 on emergency");
  });
  seed();
}


const patientCount = db.prepare("SELECT COUNT(*) AS count FROM patients").get().count;
if (patientCount === 0) {
  const addPatient = db.prepare(`
    INSERT INTO patients
      (patient_code, full_name, gender, date_of_birth, phone, email, blood_group, address, emergency_contact, admission_status, medical_history)
    VALUES (@patient_code, @full_name, @gender, @date_of_birth, @phone, @email, @blood_group, @address, @emergency_contact, @admission_status, @medical_history)
  `);
  const demoPatients = [
    {patient_code:"P-2478",full_name:"Nusrat Jahan",gender:"Female",date_of_birth:"1998-04-12",phone:"01711001001",email:"nusrat.demo@example.com",blood_group:"B+",address:"Bogura Sadar, Bogura",emergency_contact:"01711001002",admission_status:"Outpatient",medical_history:"Demo record: seasonal allergy."},
    {patient_code:"P-2477",full_name:"Rahim Uddin",gender:"Male",date_of_birth:"1975-09-21",phone:"01711001003",email:"rahim.demo@example.com",blood_group:"O+",address:"Sherpur, Bogura",emergency_contact:"01711001004",admission_status:"Admitted",medical_history:"Demo record: hypertension; monitor blood pressure."},
    {patient_code:"P-2476",full_name:"Sadia Akter",gender:"Female",date_of_birth:"2002-01-08",phone:"01711001005",email:"sadia.demo@example.com",blood_group:"A+",address:"Dupchanchia, Bogura",emergency_contact:"01711001006",admission_status:"Outpatient",medical_history:"Demo record: no known chronic condition."},
    {patient_code:"P-2475",full_name:"Mohammad Hasan",gender:"Male",date_of_birth:"1988-11-03",phone:"01711001007",email:"hasan.demo@example.com",blood_group:"AB+",address:"Shajahanpur, Bogura",emergency_contact:"01711001008",admission_status:"Discharged",medical_history:"Demo record: post-operative follow-up advised."},
    {patient_code:"P-2474",full_name:"Farzana Yasmin",gender:"Female",date_of_birth:"1967-06-15",phone:"01711001009",email:"farzana.demo@example.com",blood_group:"O-",address:"Gabtoli, Bogura",emergency_contact:"01711001010",admission_status:"Admitted",medical_history:"Demo record: type 2 diabetes; regular glucose monitoring."},
    {patient_code:"P-2473",full_name:"Arif Hossain",gender:"Male",date_of_birth:"2012-02-27",phone:"01711001011",email:"arif.demo@example.com",blood_group:"B-",address:"Kahaloo, Bogura",emergency_contact:"01711001012",admission_status:"Outpatient",medical_history:"Demo record: pediatric consultation."}
  ];
  const seedPatients = db.transaction(rows => rows.forEach(row => addPatient.run(row)));
  seedPatients(demoPatients);
}


// Additional HOSPYNEX module tables (incremental migration; existing tables are preserved).

db.exec(`CREATE TABLE IF NOT EXISTS doctors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_doctors_display ON doctors(display_name);
CREATE INDEX IF NOT EXISTS idx_doctors_status ON doctors(status);`);

db.exec(`CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_appointments_display ON appointments(display_name);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status);`);

db.exec(`CREATE TABLE IF NOT EXISTS journeys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_journeys_display ON journeys(display_name);
CREATE INDEX IF NOT EXISTS idx_journeys_status ON journeys(status);`);

db.exec(`CREATE TABLE IF NOT EXISTS beds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_beds_display ON beds(display_name);
CREATE INDEX IF NOT EXISTS idx_beds_status ON beds(status);`);

db.exec(`CREATE TABLE IF NOT EXISTS laboratory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_laboratory_display ON laboratory(display_name);
CREATE INDEX IF NOT EXISTS idx_laboratory_status ON laboratory(status);`);

db.exec(`CREATE TABLE IF NOT EXISTS medicines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_medicines_display ON medicines(display_name);
CREATE INDEX IF NOT EXISTS idx_medicines_status ON medicines(status);`);

db.exec(`CREATE TABLE IF NOT EXISTS blood_inventory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_blood_inventory_display ON blood_inventory(display_name);
CREATE INDEX IF NOT EXISTS idx_blood_inventory_status ON blood_inventory(status);`);

db.exec(`CREATE TABLE IF NOT EXISTS donors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_donors_display ON donors(display_name);
CREATE INDEX IF NOT EXISTS idx_donors_status ON donors(status);`);

db.exec(`CREATE TABLE IF NOT EXISTS blood_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_blood_requests_display ON blood_requests(display_name);
CREATE INDEX IF NOT EXISTS idx_blood_requests_status ON blood_requests(status);`);

db.exec(`CREATE TABLE IF NOT EXISTS emergencies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_emergencies_display ON emergencies(display_name);
CREATE INDEX IF NOT EXISTS idx_emergencies_status ON emergencies(status);`);

db.exec(`CREATE TABLE IF NOT EXISTS ambulances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ambulances_display ON ambulances(display_name);
CREATE INDEX IF NOT EXISTS idx_ambulances_status ON ambulances(status);`);

db.exec(`CREATE TABLE IF NOT EXISTS equipment (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_equipment_display ON equipment(display_name);
CREATE INDEX IF NOT EXISTS idx_equipment_status ON equipment(status);`);

db.exec(`CREATE TABLE IF NOT EXISTS ot_schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ot_schedules_display ON ot_schedules(display_name);
CREATE INDEX IF NOT EXISTS idx_ot_schedules_status ON ot_schedules(status);`);

db.exec(`CREATE TABLE IF NOT EXISTS bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_bills_display ON bills(display_name);
CREATE INDEX IF NOT EXISTS idx_bills_status ON bills(status);`);

db.exec(`CREATE TABLE IF NOT EXISTS visitors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_visitors_display ON visitors(display_name);
CREATE INDEX IF NOT EXISTS idx_visitors_status ON visitors(status);`);

db.exec(`CREATE TABLE IF NOT EXISTS staff (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_code TEXT NOT NULL UNIQUE,
  
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_staff_display ON staff(display_name);
CREATE INDEX IF NOT EXISTS idx_staff_status ON staff(status);`);

// Seed module demonstration records once. All records are marked as DEMO in the UI/API.
const moduleSeed = [
  ["doctors", "Doctors & Staff", "Doctor / Staff"],
  ["appointments", "Appointments & Queue", "Appointment"],
  ["journeys", "Patient Journey", "Journey Record"],
  ["beds", "Bed Management", "Bed"],
  ["laboratory", "Laboratory", "Lab Test"],
  ["medicines", "Pharmacy & Inventory", "Medicine"],
  ["blood_inventory", "Blood Bank", "Blood Unit"],
  ["donors", "Blood Donors", "Donor"],
  ["blood_requests", "Blood Requests", "Blood Request"],
  ["emergencies", "Emergency Management", "Emergency"],
  ["ambulances", "Ambulance Tracking", "Ambulance"],
  ["equipment", "Equipment Management", "Equipment"],
  ["ot_schedules", "OT Management", "OT Schedule"],
  ["bills", "Billing & Discharge", "Bill / Payment"],
  ["visitors", "Visitor Management", "Visitor"],
  ["staff", "Staff Directory", "Staff"],
];

for (const [table, title, label] of moduleSeed) {
  const count = db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count;
  if (!count) {
    const patientId = db.prepare("SELECT id FROM patients ORDER BY id LIMIT 1").get()?.id || null;
    const code = table.toUpperCase().slice(0,3) + "-DEMO-001";
    const detail = { source: "DEMO", note: "Sample data for development; not live hospital data." };
    if (table === "doctors") Object.assign(detail,{department:"Cardiology",specialty:"Internal Medicine",phone:"01710002001",email:"doctor.demo@example.com",role:"Doctor",shift:"Morning"});
    if (table === "appointments") Object.assign(detail,{appointment_date:"2026-12-26",appointment_time:"10:30",token_number:"T-001",reason:"General consultation"});
    if (table === "journeys") Object.assign(detail,{current_stage:"Doctor Consultation",assigned_doctor:"Dr. Demo"});
    if (table === "beds") Object.assign(detail,{ward:"General Ward",bed_type:"Standard",floor:"2nd Floor"});
    if (table === "laboratory") Object.assign(detail,{test_name:"Complete Blood Count",sample_status:"Collected",result:"Pending"});
    if (table === "medicines") Object.assign(detail,{category:"Analgesic",quantity:120,unit:"Tablets",reorder_level:25,expiry_date:"2027-12-31",unit_price:5});
    if (table === "blood_inventory") Object.assign(detail,{blood_group:"O+",units:12,reserved_units:2,collection_date:"2026-12-20",expiry_date:"2027-01-31"});
    if (table === "donors") Object.assign(detail,{blood_group:"B+",phone:"01710003001",eligibility:"Eligible"});
    if (table === "blood_requests") Object.assign(detail,{blood_group:"O+",units_required:2,priority:"High",request_date:"2026-12-25"});
    if (table === "emergencies") Object.assign(detail,{priority:"High",emergency_type:"Accident",assigned_doctor:"Dr. Demo",bed_type:"ICU"});
    if (table === "ambulances") Object.assign(detail,{vehicle_number:"BOG-AMB-001",driver_name:"Demo Driver",driver_phone:"01710004001",current_location:"Bogura Sadar"});
    if (table === "equipment") Object.assign(detail,{category:"Monitoring",location:"ICU",condition:"Good",last_maintenance:"2026-12-01",next_maintenance:"2027-03-01"});
    if (table === "ot_schedules") Object.assign(detail,{theatre_name:"OT-01",surgeon:"Dr. Demo",procedure_name:"Demo Procedure",schedule_date:"2026-12-27",start_time:"10:00",end_time:"12:00"});
    if (table === "bills") Object.assign(detail,{bill_date:"2026-12-25",subtotal:5000,discount:0,total:5000,paid_amount:2500,payment_method:"Cash",discharge_status:"Pending"});
    if (table === "visitors") Object.assign(detail,{relationship:"Relative",phone:"01710005001",visit_date:"2026-12-25",check_in:"11:00",pass_number:"VP-001"});
    if (table === "staff") Object.assign(detail,{department:"Nursing",job_title:"Nurse",phone:"01710006001",email:"nurse.demo@example.com",shift:"Day"});
    const displayName = detail.full_name || detail.medicine_name || detail.equipment_name || detail.vehicle_number || detail.visitor_name || label + " Demo";
    db.prepare(`INSERT INTO ${table} (record_code, ${table in {} ? "" : ""} display_name, status, details_json) VALUES (?, ?, ?, ?)`)
      .run(code, displayName, "Active", JSON.stringify(detail));
  }
}

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(session({
  name: "hospynex.sid",
  secret: process.env.SESSION_SECRET || "change-this-secret-before-deployment",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 1000 * 60 * 60 * 8
  }
}));

function requireAuth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ message: "Please log in first." });
  next();
}
function requirePageAuth(req, res, next) {
  if (!req.session.user) return res.redirect("/");
  next();
}
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session.user) return res.status(401).json({ message: "Please log in first." });
    if (!roles.includes(req.session.user.role)) return res.status(403).json({ message: "You do not have permission to perform this action." });
    next();
  };
}

app.get("/welcome.html", requirePageAuth, (_req, res) => res.sendFile(path.join(__dirname, "public", "welcome.html")));
app.get("/patients.html", requirePageAuth, (_req, res) => res.sendFile(path.join(__dirname, "public", "patients.html")));
app.get("/module.html", requirePageAuth, (_req, res) => res.sendFile(path.join(__dirname, "public", "module.html")));
app.use(express.static(path.join(__dirname, "public")));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many login attempts. Please try again in 15 minutes." }
});

app.post("/api/login", loginLimiter, (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required." });
  }

  const user = db.prepare(`
    SELECT id, name, email, password_hash, role, department, active
    FROM users WHERE email = ?
  `).get(email);

  if (!user || !user.active || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ message: "Incorrect email or password." });
  }

  req.session.user = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department
  };

  return res.json({
    message: "Login successful.",
    user: req.session.user,
    redirect: "/welcome.html"
  });
});

app.get("/api/me", (req, res) => {
  if (!req.session.user) return res.status(401).json({ message: "Not logged in." });
  res.json({ user: req.session.user });
});

app.post("/api/logout", (req, res) => {
  req.session.destroy((err) => {
    if (err) return res.status(500).json({ message: "Could not log out." });
    res.clearCookie("hospynex.sid");
    res.json({ message: "Logged out successfully." });
  });
});

app.get("/api/demo-data", (req, res) => {
  if (!req.session.user) return res.status(401).json({ message: "Please log in first." });
  const stats = db.prepare("SELECT metric, value, detail FROM hospital_stats ORDER BY id").all();
  res.json({ stats });
});


// Patient Management API — demo records are seeded once and remain editable in SQLite.
const patientSelect = `
  SELECT id, patient_code, full_name, gender, date_of_birth, phone, email,
         blood_group, address, emergency_contact, admission_status,
         medical_history, created_at, updated_at
  FROM patients
`;
const allowedPatientFields = new Set([
  "full_name","gender","date_of_birth","phone","email","blood_group",
  "address","emergency_contact","admission_status","medical_history"
]);
function validatePatient(body, isUpdate = false) {
  const data = {};
  for (const key of allowedPatientFields) {
    if (body[key] !== undefined) data[key] = typeof body[key] === "string" ? body[key].trim() : body[key];
  }
  if (!isUpdate || data.full_name !== undefined) {
    if (!data.full_name || data.full_name.length < 2 || data.full_name.length > 120) {
      return { error: "Patient name must be between 2 and 120 characters." };
    }
  }
  if (!isUpdate || data.gender !== undefined) {
    if (!["Male","Female","Other"].includes(data.gender)) return { error: "Select a valid gender." };
  }
  if (!isUpdate || data.phone !== undefined) {
    if (!/^[0-9+()\-\s]{7,20}$/.test(data.phone || "")) return { error: "Enter a valid phone number." };
  }
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return { error: "Enter a valid email address." };
  if (data.admission_status && !["Outpatient","Admitted","Discharged"].includes(data.admission_status)) return { error: "Select a valid admission status." };
  if (data.blood_group && !["A+","A-","B+","B-","AB+","AB-","O+","O-"].includes(data.blood_group)) return { error: "Select a valid blood group." };
  return { data };
}
function nextPatientCode() {
  const row = db.prepare("SELECT MAX(CAST(SUBSTR(patient_code, 3) AS INTEGER)) AS maxCode FROM patients WHERE patient_code GLOB 'P-[0-9]*'").get();
  return `P-${String((row.maxCode || 2472) + 1)}`;
}

app.get("/api/patients", requireAuth, (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(5, parseInt(req.query.limit, 10) || 10));
  const search = String(req.query.search || "").trim();
  const status = String(req.query.status || "").trim();
  const where = [];
  const params = [];
  if (search) {
    where.push("(patient_code LIKE ? OR full_name LIKE ? OR phone LIKE ?)");
    params.push(`%${search}%`,`%${search}%`,`%${search}%`);
  }
  if (status && ["Outpatient","Admitted","Discharged"].includes(status)) {
    where.push("admission_status = ?");
    params.push(status);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = db.prepare(`SELECT COUNT(*) AS total FROM patients ${clause}`).get(...params).total;
  const rows = db.prepare(`${patientSelect} ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...params, limit, (page - 1) * limit);
  res.json({ patients: rows, pagination: { page, limit, total, pages: Math.ceil(total / limit) }, dataMode: "DEMO" });
});

app.get("/api/patients/:id", requireAuth, (req, res) => {
  const patient = db.prepare(`${patientSelect} WHERE id = ?`).get(Number(req.params.id));
  if (!patient) return res.status(404).json({ message: "Patient not found." });
  res.json({ patient, dataMode: "DEMO" });
});

app.post("/api/patients", requireAuth, (req, res) => {
  const checked = validatePatient(req.body || {});
  if (checked.error) return res.status(400).json({ message: checked.error });
  const data = checked.data;
  const patient_code = nextPatientCode();
  try {
    const result = db.prepare(`
      INSERT INTO patients (patient_code, full_name, gender, date_of_birth, phone, email, blood_group, address, emergency_contact, admission_status, medical_history)
      VALUES (@patient_code, @full_name, @gender, @date_of_birth, @phone, @email, @blood_group, @address, @emergency_contact, @admission_status, @medical_history)
    `).run({patient_code, date_of_birth:"",email:"",blood_group:"",address:"",emergency_contact:"",admission_status:"Outpatient",medical_history:"",...data});
    const patient = db.prepare(`${patientSelect} WHERE id = ?`).get(result.lastInsertRowid);
    res.status(201).json({ message: "Patient registered successfully.", patient, dataMode: "DEMO" });
  } catch (error) {
    res.status(500).json({ message: "Could not register patient.", detail: error.message });
  }
});

app.put("/api/patients/:id", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT id FROM patients WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ message: "Patient not found." });
  const checked = validatePatient(req.body || {}, true);
  if (checked.error) return res.status(400).json({ message: checked.error });
  const entries = Object.entries(checked.data);
  if (!entries.length) return res.status(400).json({ message: "No patient fields were provided." });
  const setClause = entries.map(([key]) => `${key} = @${key}`).join(", ");
  db.prepare(`UPDATE patients SET ${setClause}, updated_at = CURRENT_TIMESTAMP WHERE id = @id`).run({...checked.data,id});
  const patient = db.prepare(`${patientSelect} WHERE id = ?`).get(id);
  res.json({ message: "Patient information updated.", patient, dataMode: "DEMO" });
});

app.delete("/api/patients/:id", requireRole("Super Admin","Administrator","admin") , (req, res) => {
  const result = db.prepare("DELETE FROM patients WHERE id = ?").run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ message: "Patient not found." });
  res.json({ message: "Patient record deleted." });
});



// Generic CRUD APIs for remaining HOSPYNEX modules. Patient management keeps its dedicated API above.
const MODULES = {"doctors": {"title": "Doctors & Staff", "label": "Doctor / Staff", "fields": ["record_code", "full_name", "department", "specialty", "phone", "email", "role", "shift", "status"], "display": "full_name"}, "appointments": {"title": "Appointments & Queue", "label": "Appointment", "fields": ["record_code", "patient_id", "doctor_id", "appointment_date", "appointment_time", "token_number", "reason", "status"], "display": "record_code"}, "journeys": {"title": "Patient Journey", "label": "Journey Record", "fields": ["record_code", "patient_id", "current_stage", "assigned_doctor", "notes", "status"], "display": "record_code"}, "beds": {"title": "Bed Management", "label": "Bed", "fields": ["record_code", "ward", "bed_type", "floor", "patient_id", "status", "notes"], "display": "record_code"}, "laboratory": {"title": "Laboratory", "label": "Lab Test", "fields": ["record_code", "patient_id", "test_name", "sample_status", "result", "requested_by", "status"], "display": "record_code"}, "medicines": {"title": "Pharmacy & Inventory", "label": "Medicine", "fields": ["record_code", "medicine_name", "category", "quantity", "unit", "reorder_level", "expiry_date", "unit_price", "status"], "display": "medicine_name"}, "blood_inventory": {"title": "Blood Bank", "label": "Blood Unit", "fields": ["record_code", "blood_group", "units", "reserved_units", "collection_date", "expiry_date", "status"], "display": "record_code"}, "donors": {"title": "Blood Donors", "label": "Donor", "fields": ["record_code", "full_name", "blood_group", "phone", "last_donation", "eligibility", "status"], "display": "full_name"}, "blood_requests": {"title": "Blood Requests", "label": "Blood Request", "fields": ["record_code", "patient_id", "blood_group", "units_required", "priority", "request_date", "status"], "display": "record_code"}, "emergencies": {"title": "Emergency Management", "label": "Emergency", "fields": ["record_code", "patient_id", "priority", "emergency_type", "assigned_doctor", "bed_type", "notes", "status"], "display": "record_code"}, "ambulances": {"title": "Ambulance Tracking", "label": "Ambulance", "fields": ["record_code", "vehicle_number", "driver_name", "driver_phone", "current_location", "latitude", "longitude", "status"], "display": "vehicle_number"}, "equipment": {"title": "Equipment Management", "label": "Equipment", "fields": ["record_code", "equipment_name", "category", "location", "condition", "last_maintenance", "next_maintenance", "status"], "display": "equipment_name"}, "ot_schedules": {"title": "OT Management", "label": "OT Schedule", "fields": ["record_code", "theatre_name", "patient_id", "surgeon", "procedure_name", "schedule_date", "start_time", "end_time", "status"], "display": "record_code"}, "bills": {"title": "Billing & Discharge", "label": "Bill / Payment", "fields": ["record_code", "patient_id", "bill_date", "subtotal", "discount", "total", "paid_amount", "payment_method", "discharge_status", "status"], "display": "record_code"}, "visitors": {"title": "Visitor Management", "label": "Visitor", "fields": ["record_code", "visitor_name", "patient_id", "relationship", "phone", "visit_date", "check_in", "check_out", "pass_number", "status"], "display": "visitor_name"}, "staff": {"title": "Staff Directory", "label": "Staff", "fields": ["record_code", "full_name", "department", "job_title", "phone", "email", "shift", "status"], "display": "full_name"}};

app.get("/api/modules", requireAuth, (_req,res) => {
  res.json({ modules: Object.entries(MODULES).map(([key,m])=>({key,title:m.title,label:m.label})), dataMode:"DEMO" });
});
app.get("/api/modules/:module", requireAuth, (req,res) => {
  const cfg=MODULES[req.params.module]; if(!cfg) return res.status(404).json({message:"Module not found."});
  const page=Math.max(1,parseInt(req.query.page,10)||1), limit=Math.min(100,Math.max(5,parseInt(req.query.limit,10)||20));
  const search=String(req.query.search||"").trim(), status=String(req.query.status||"").trim();
  const table=req.params.module, clauses=[], params=[];
  if(search){clauses.push("(display_name LIKE ? OR record_code LIKE ? OR details_json LIKE ?)");params.push(`%${search}%`,`%${search}%`,`%${search}%`);}
  if(status){clauses.push("status = ?");params.push(status);}
  const where=clauses.length?"WHERE "+clauses.join(" AND "):"";
  const total=db.prepare(`SELECT COUNT(*) total FROM ${table} ${where}`).get(...params).total;
  const rows=db.prepare(`SELECT * FROM ${table} ${where} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...params,limit,(page-1)*limit)
    .map(r=>({...r,details:JSON.parse(r.details_json||"{}")}));
  res.json({records:rows,pagination:{page,limit,total,pages:Math.ceil(total/limit)},dataMode:"DEMO"});
});
app.post("/api/modules/:module", requireAuth, (req,res) => {
  const table=req.params.module,cfg=MODULES[table]; if(!cfg) return res.status(404).json({message:"Module not found."});
  const body=req.body||{}, details={};
  for(const field of cfg.fields){if(body[field]!==undefined)details[field]=String(body[field]).trim();}
  if(!Object.keys(details).length) return res.status(400).json({message:"Enter at least one record field."});
  const display=String(details[cfg.display]||details.full_name||details.medicine_name||details.equipment_name||details.vehicle_number||details.visitor_name||cfg.label+" Record").trim();
  const code=String(body.record_code||`${table.slice(0,3).toUpperCase()}-${Date.now().toString().slice(-8)}`);
  const status=String(body.status||details.status||"Active");
  const patientId=details.patient_id?Number(details.patient_id):null;
  try{
    const result=db.prepare(`INSERT INTO ${table}(record_code,${cfg.fields.includes("patient_id")?"patient_id,":""}display_name,status,details_json) VALUES (?,${cfg.fields.includes("patient_id")?"?,":""}?,?,?)`)
      .run(...[code,...(cfg.fields.includes("patient_id")?[patientId]:[]),display,status,JSON.stringify(details)]);
    const row=db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(result.lastInsertRowid);
    res.status(201).json({message:"Record created.",record:{...row,details},dataMode:"DEMO"});
  }catch(e){res.status(400).json({message:e.message.includes("UNIQUE")?"Record code already exists.":"Could not create record.",detail:e.message});}
});
app.put("/api/modules/:module/:id", requireAuth, (req,res) => {
  const table=req.params.module,cfg=MODULES[table]; if(!cfg) return res.status(404).json({message:"Module not found."});
  const id=Number(req.params.id),old=db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id);
  if(!old)return res.status(404).json({message:"Record not found."});
  const details={...JSON.parse(old.details_json||"{}")};
  for(const field of cfg.fields){if(req.body?.[field]!==undefined)details[field]=String(req.body[field]).trim();}
  const display=String(details[cfg.display]||old.display_name);
  const status=String(req.body?.status||old.status);
  const patientId=details.patient_id?Number(details.patient_id):null;
  db.prepare(`UPDATE ${table} SET ${cfg.fields.includes("patient_id")?"patient_id=?,":""}display_name=?,status=?,details_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`)
    .run(...[...(cfg.fields.includes("patient_id")?[patientId]:[]),display,status,JSON.stringify(details),id]);
  const row=db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id);
  res.json({message:"Record updated.",record:{...row,details},dataMode:"DEMO"});
});
app.delete("/api/modules/:module/:id", requireRole("Super Admin","Administrator","admin"), (req,res) => {
  const table=req.params.module;if(!MODULES[table])return res.status(404).json({message:"Module not found."});
  const result=db.prepare(`DELETE FROM ${table} WHERE id=?`).run(Number(req.params.id));
  if(!result.changes)return res.status(404).json({message:"Record not found."});
  res.json({message:"Record deleted."});
});
app.get("/api/dashboard/summary", requireAuth, (_req,res) => {
 const count=t=>db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;
 const admitted=db.prepare("SELECT COUNT(*) n FROM patients WHERE admission_status='Admitted'").get().n;
 const beds=count("beds"), ambulances=count("ambulances"), emergencies=count("emergencies");
 const appointments=count("appointments");
 res.json({dataMode:"DEMO",summary:{totalPatients:count("patients"),appointments,availableBeds:Math.max(0,beds-db.prepare("SELECT COUNT(*) n FROM beds WHERE status='Occupied'").get().n),occupiedBeds:db.prepare("SELECT COUNT(*) n FROM beds WHERE status='Occupied'").get().n,admittedPatients:admitted,activeAmbulances:db.prepare("SELECT COUNT(*) n FROM ambulances WHERE status IN ('Active','On Duty','On Emergency')").get().n,activeEmergencies:db.prepare("SELECT COUNT(*) n FROM emergencies WHERE status NOT IN ('Closed','Resolved')").get().n,medicineItems:count("medicines"),bloodUnits:db.prepare("SELECT COALESCE(SUM(CAST(json_extract(details_json,'$.units') AS INTEGER)),0) n FROM blood_inventory").get().n}});
});

app.get("/api/health", (_req, res) => res.json({ status: "ok", app: "HOSPYNEX" }));

app.listen(PORT, () => {
  console.log(`HOSPYNEX is running at http://localhost:${PORT}`);
});
