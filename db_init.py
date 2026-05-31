import sqlite3
import csv
import urllib.request
import os
import re

SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/1GswjudCXoihmGcyHVyrcOGktVaOp3ouE_Zv95wJvsy0/export?format=csv&gid=0'
DB_PATH = '/Users/nattabhong/Documents/antigravity/Sala Corporate/sala_corporate.db'
LOCAL_CSV_PATH = '/Users/nattabhong/Documents/antigravity/Sala Corporate/sala_corporate.csv'

def clean_date(date_str):
    if not date_str or date_str in ["ไม่ระบุ", "0", "no", "00", "0000-00-00", ""]:
        return None
    date_str = date_str.strip()
    
    # If there is a comma or space (e.g. "8/4/2026, 14:43:16" or "2026-04-10 12:00:00"), take only the date part
    date_part = re.split(r'[\s,]+', date_str)[0]
    
    try:
        # Check standard format D/M/YYYY
        parts = date_part.split('/')
        if len(parts) == 3:
            day, month, year = parts
            # Handle standard 4 digit year
            if len(year) == 4:
                return f"{int(year):04d}-{int(month):02d}-{int(day):02d}"
            # Handle 2 digit year
            elif len(year) == 2:
                year_val = int(year)
                year_val = 2000 + year_val if year_val < 50 else 1900 + year_val
                return f"{year_val:04d}-{int(month):02d}-{int(day):02d}"
    except Exception:
        pass
        
    # Try YYYY-MM-DD
    if re.match(r'^\d{4}-\d{2}-\d{2}$', date_part):
        return date_part
        
    return None

def clean_int(val_str):
    if not val_str or val_str in ["ไม่ระบุ", "0", "no", ""]:
        return 0
    try:
        # Remove any non-digit/non-minus chars
        cleaned = re.sub(r'[^\d\-]', '', val_str)
        if not cleaned:
            return 0
        return int(cleaned)
    except Exception:
        return 0

def fetch_data():
    print(f"Downloading latest Google Sheet CSV from URL...")
    req = urllib.request.Request(
        SHEET_CSV_URL, 
        headers={'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'}
    )
    with urllib.request.urlopen(req) as response:
        content = response.read()
    
    # Save a local backup copy
    with open(LOCAL_CSV_PATH, 'wb') as f:
        f.write(content)
    print(f"Saved backup CSV to {LOCAL_CSV_PATH}")
    return content.decode('utf-8')

def init_db():
    print("Initializing database...")
    
    # Ensure database folder exists
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    
    csv_data = ""
    try:
        csv_data = fetch_data()
    except Exception as e:
        print(f"Warning: Could not fetch online Google Sheet: {e}")
        # Fallback to local backup CSV if available
        if os.path.exists(LOCAL_CSV_PATH):
            print("Reading from local CSV backup...")
            with open(LOCAL_CSV_PATH, 'r', encoding='utf-8', errors='ignore') as f:
                csv_data = f.read()
        else:
            raise Exception("No data source available (cannot download sheet and no local CSV backup exists).")
            
    # Parse CSV content
    reader = csv.reader(csv_data.strip().splitlines())
    header = next(reader)
    
    # Clean the headers: handle duplicate names by appending column index
    seen_headers = {}
    cleaned_header = []
    for idx, h in enumerate(header):
        h_clean = h.strip()
        if not h_clean:
            h_clean = f"Unnamed_{idx}"
            
        if h_clean in seen_headers:
            # We have a duplicate header
            unique_h = f"{h_clean}_{idx}"
            cleaned_header.append(unique_h)
        else:
            seen_headers[h_clean] = idx
            cleaned_header.append(h_clean)
            
    print(f"Database contains {len(cleaned_header)} unique columns.")
    
    # Establish SQLite connection
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    # Drop existing visits table
    cursor.execute("DROP TABLE IF EXISTS visits")
    
    # Prepare create table statement
    create_cols = []
    for col in cleaned_header:
        create_cols.append(f"[{col}] TEXT")
        
    # Add custom cleaned columns for fast filtering/indexing/sorting
    create_cols.append("[วันที่เยี่ยม_clean] TEXT")
    create_cols.append("[วันที่ส่งมอบ_clean] TEXT")
    create_cols.append("[วันที่ทำรายงาน_clean] TEXT")
    create_cols.append("[วันที่นัดหมายครั้งถัดไป_clean] TEXT")
    create_cols.append("[จำนวนคัน_clean] INTEGER")
    
    create_sql = f"CREATE TABLE visits ({', '.join(create_cols)})"
    cursor.execute(create_sql)
    conn.commit()
    print("Table 'visits' created successfully.")
    
    # Map header indices for cleaned columns
    # We use cleaned_header to find original column indices
    idx_visit_date = cleaned_header.index("วันที่เยี่ยม") if "วันที่เยี่ยม" in cleaned_header else -1
    idx_delivery_date = cleaned_header.index("วันที่ส่งมอบ") if "วันที่ส่งมอบ" in cleaned_header else -1
    idx_report_date = cleaned_header.index("วันที่ทำรายงาน") if "วันที่ทำรายงาน" in cleaned_header else -1
    idx_next_date = cleaned_header.index("วันที่นัดหมายครั้งถัดไป") if "วันที่นัดหมายครั้งถัดไป" in cleaned_header else -1
    idx_qty = cleaned_header.index("จำนวนคัน") if "จำนวนคัน" in cleaned_header else -1
    
    # Insertion statement
    placeholders = ", ".join(["?"] * (len(cleaned_header) + 5))
    insert_sql = f"INSERT INTO visits VALUES ({placeholders})"
    
    rows_inserted = 0
    batch = []
    
    for row in reader:
        if not row:
            continue
            
        # Standardize row length
        if len(row) < len(header):
            row = row + [""] * (len(header) - len(row))
        elif len(row) > len(header):
            row = row[:len(header)]
            
        # Clean specific fields
        visit_date = clean_date(row[idx_visit_date]) if idx_visit_date != -1 else None
        delivery_date = clean_date(row[idx_delivery_date]) if idx_delivery_date != -1 else None
        report_date = clean_date(row[idx_report_date]) if idx_report_date != -1 else None
        next_date = clean_date(row[idx_next_date]) if idx_next_date != -1 else None
        qty = clean_int(row[idx_qty]) if idx_qty != -1 else 0
        
        # Build full row
        full_row = row + [visit_date, delivery_date, report_date, next_date, qty]
        batch.append(full_row)
        rows_inserted += 1
        
    if batch:
        cursor.executemany(insert_sql, batch)
        conn.commit()
        print(f"Inserted {rows_inserted} rows of visit plans into database.")
        
    # Create indexes for performance
    print("Creating database indexes...")
    cursor.execute("CREATE INDEX idx_visit_planid ON visits (PlanID)")
    cursor.execute("CREATE INDEX idx_visit_branch ON visits ([สาขา])")
    cursor.execute("CREATE INDEX idx_visit_sc ON visits ([SC])")
    cursor.execute("CREATE INDEX idx_visit_status ON visits ([สถานะ])")
    cursor.execute("CREATE INDEX idx_visit_business ON visits ([ประเภทธุรกิจ])")
    cursor.execute("CREATE INDEX idx_visit_date_clean ON visits (วันที่เยี่ยม_clean)")
    cursor.execute("CREATE INDEX idx_visit_qty_clean ON visits (จำนวนคัน_clean)")
    
    conn.commit()
    conn.close()
    print("Database initialization and indexing completed successfully.")

if __name__ == '__main__':
    init_db()
