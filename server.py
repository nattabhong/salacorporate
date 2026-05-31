import http.server
import socketserver
import urllib.parse
import sqlite3
import json
import os
import db_init

PORT = 8080
DB_PATH = '/Users/nattabhong/Documents/antigravity/Sala Corporate/sala_corporate.db'
WORKSPACE_PATH = '/Users/nattabhong/Documents/antigravity/Sala Corporate'

# Ensure database exists and is initialized on startup
if not os.path.exists(DB_PATH):
    print("Database not found. Initializing on startup...")
    try:
        db_init.init_db()
    except Exception as e:
        print(f"Startup DB init error: {e}")

class CorporateAPIHandler(http.server.BaseHTTPRequestHandler):
    
    def log_message(self, format, *args):
        # Suppress logging of each request to avoid cluttered terminal
        pass

    def do_OPTIONS(self):
        # Support CORS preflight
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def do_POST(self):
        parsed_url = urllib.parse.urlparse(self.path)
        path = parsed_url.path

        if path == '/api/sync':
            self.handle_sync()
        else:
            self.send_error_response(404, "Endpoint not found")

    def do_GET(self):
        parsed_url = urllib.parse.urlparse(self.path)
        path = parsed_url.path
        query_params = urllib.parse.parse_qs(parsed_url.query)

        if path.startswith('/api/'):
            self.handle_api(path, query_params)
        else:
            self.handle_static(path)

    def handle_static(self, path):
        if path == '/' or path == '':
            path = '/index.html'

        # Build absolute file path safely
        safe_path = os.path.normpath(path.lstrip('/'))
        file_path = os.path.join(WORKSPACE_PATH, safe_path)

        # Check if file exists and is within workspace
        if os.path.exists(file_path) and os.path.isfile(file_path) and file_path.startswith(WORKSPACE_PATH):
            ext = os.path.splitext(file_path)[1].lower()
            mime_types = {
                '.html': 'text/html; charset=utf-8',
                '.css': 'text/css; charset=utf-8',
                '.js': 'application/javascript; charset=utf-8',
                '.json': 'application/json; charset=utf-8',
                '.png': 'image/png',
                '.jpg': 'image/jpeg',
                '.svg': 'image/svg+xml',
                '.ico': 'image/x-icon'
            }
            content_type = mime_types.get(ext, 'application/octet-stream')

            try:
                with open(file_path, 'rb') as f:
                    content = f.read()
                self.send_response(200)
                self.send_header('Content-Type', content_type)
                self.send_header('Content-Length', len(content))
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(content)
            except Exception as e:
                self.send_error_response(500, f"Error reading file: {str(e)}")
        else:
            self.send_error_response(404, "File not found")

    def handle_sync(self):
        try:
            print("Triggering database sync from Google Sheets...")
            db_init.init_db()
            response = {"success": True, "message": "Database sync completed successfully."}
            self.send_json_response(response)
        except Exception as e:
            print(f"Sync error: {e}")
            self.send_error_response(500, f"Synchronization failed: {str(e)}")

    def handle_api(self, path, params):
        try:
            conn = sqlite3.connect(DB_PATH)
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()

            if path == '/api/filters':
                filters = {}
                
                # Fetch branches (สาขา)
                cursor.execute("SELECT DISTINCT [สาขา] FROM visits WHERE [สาขา] != '' AND [สาขา] IS NOT NULL ORDER BY [สาขา]")
                filters['branches'] = [r[0] for r in cursor.fetchall()]

                # Fetch SCs (SC)
                cursor.execute("SELECT DISTINCT [SC] FROM visits WHERE [SC] != '' AND [SC] IS NOT NULL ORDER BY [SC]")
                filters['scs'] = [r[0] for r in cursor.fetchall()]

                # Fetch Statuses (สถานะ)
                cursor.execute("SELECT DISTINCT [สถานะ] FROM visits WHERE [สถานะ] != '' AND [สถานะ] IS NOT NULL ORDER BY [สถานะ]")
                filters['statuses'] = [r[0] for r in cursor.fetchall()]

                # Fetch Business Types (ประเภทธุรกิจ)
                cursor.execute("SELECT DISTINCT [ประเภทธุรกิจ] FROM visits WHERE [ประเภทธุรกิจ] != '' AND [ประเภทธุรกิจ] IS NOT NULL ORDER BY [ประเภทธุรกิจ]")
                filters['business_types'] = [r[0] for r in cursor.fetchall()]

                # Fetch Customer Types (ประเภทลูกค้า)
                cursor.execute("SELECT DISTINCT [ประเภทลูกค้า] FROM visits WHERE [ประเภทลูกค้า] != '' AND [ประเภทลูกค้า] IS NOT NULL ORDER BY [ประเภทลูกค้า]")
                filters['customer_types'] = [r[0] for r in cursor.fetchall()]

                self.send_json_response(filters)

            elif path == '/api/stats':
                where_str, values = self.build_where_clause(params)
                
                # Total visits, active leads, closed won deals, total cars
                sql_main = f"""
                    SELECT 
                        COUNT(*) as total_visits,
                        SUM(CASE WHEN [สถานะ] LIKE 'รอดำเนินการ%' OR [สถานะ] LIKE 'กำลังติดตาม%' THEN 1 ELSE 0 END) as active_leads,
                        SUM(CASE WHEN [สถานะ] LIKE 'ปิดการขาย%' OR [สถานะ] LIKE 'ส่งมอบแล้ว%' THEN 1 ELSE 0 END) as closed_won,
                        SUM(จำนวนคัน_clean) as total_cars
                    FROM visits {where_str}
                """
                cursor.execute(sql_main, values)
                stats_row = dict(cursor.fetchone())
                
                total = stats_row['total_visits'] or 0
                won = stats_row['closed_won'] or 0
                won_rate = (won / total * 100) if total > 0 else 0
                
                stats = {
                    'total_visits': total,
                    'active_leads': stats_row['active_leads'] or 0,
                    'closed_won': won,
                    'total_cars': stats_row['total_cars'] or 0,
                    'won_rate': round(won_rate, 1)
                }
                self.send_json_response(stats)

            elif path == '/api/charts':
                where_str, values = self.build_where_clause(params)
                charts = {}

                # Monthly visits trend
                where_date_filter = " AND วันที่เยี่ยม_clean IS NOT NULL AND วันที่เยี่ยม_clean != ''"
                sql_monthly = f"""
                    SELECT 
                        strftime('%Y-%m', วันที่เยี่ยม_clean) as month_key,
                        COUNT(*) as count,
                        SUM(จำนวนคัน_clean) as cars
                    FROM visits
                    {where_str + (where_date_filter if where_str else "WHERE " + where_date_filter.lstrip(" AND"))}
                    GROUP BY month_key
                    ORDER BY month_key ASC
                    LIMIT 24
                """
                cursor.execute(sql_monthly, values)
                charts['monthly_visits'] = [dict(r) for r in cursor.fetchall()]

                # Branch breakdown
                sql_branch = f"""
                    SELECT 
                        COALESCE([สาขา], 'ไม่ระบุ') as branch,
                        COUNT(*) as count,
                        SUM(จำนวนคัน_clean) as cars
                    FROM visits
                    {where_str}
                    GROUP BY branch
                    ORDER BY count DESC
                """
                cursor.execute(sql_branch, values)
                charts['branch_visits'] = [dict(r) for r in cursor.fetchall()]

                # SC Activity
                sql_sc = f"""
                    SELECT 
                        COALESCE([SC], 'ไม่ระบุ') as sc,
                        COUNT(*) as count,
                        SUM(จำนวนคัน_clean) as cars
                    FROM visits
                    {where_str}
                    GROUP BY sc
                    ORDER BY count DESC
                    LIMIT 15
                """
                cursor.execute(sql_sc, values)
                charts['sc_visits'] = [dict(r) for r in cursor.fetchall()]

                # Business Type breakdown
                sql_business = f"""
                    SELECT 
                        COALESCE([ประเภทธุรกิจ], 'ไม่ระบุ') as business,
                        COUNT(*) as count,
                        SUM(จำนวนคัน_clean) as cars
                    FROM visits
                    {where_str}
                    GROUP BY business
                    ORDER BY count DESC
                    LIMIT 10
                """
                cursor.execute(sql_business, values)
                charts['business_visits'] = [dict(r) for r in cursor.fetchall()]

                # Status breakdown
                sql_status = f"""
                    SELECT 
                        COALESCE([สถานะ], 'ไม่ระบุ') as status,
                        COUNT(*) as count
                    FROM visits
                    {where_str}
                    GROUP BY status
                    ORDER BY count DESC
                """
                cursor.execute(sql_status, values)
                charts['status_visits'] = [dict(r) for r in cursor.fetchall()]

                self.send_json_response(charts)

            elif path == '/api/visits':
                where_str, values = self.build_where_clause(params)

                # Sorting parameters
                allowed_sort_cols = {
                    'date': 'วันที่เยี่ยม_clean',
                    'qty': 'จำนวนคัน_clean',
                    'branch': 'สาขา',
                    'sc': 'SC',
                    'status': 'สถานะ',
                    'company': 'ชื่อบริษัท',
                    'plan_id': 'PlanID'
                }
                sort_col = allowed_sort_cols.get(params.get('sort', ['date'])[0], 'วันที่เยี่ยม_clean')
                sort_order = 'DESC' if params.get('order', ['desc'])[0].upper() == 'DESC' else 'ASC'

                # Pagination parameters
                try:
                    page = int(params.get('page', [1])[0])
                    limit = int(params.get('limit', [10])[0])
                except ValueError:
                    page = 1
                    limit = 10
                
                offset = (page - 1) * limit

                # Count total matching query
                sql_count = f"SELECT COUNT(*) FROM visits {where_str}"
                cursor.execute(sql_count, values)
                total_records = cursor.fetchone()[0]

                # Fetch records
                sql_select = f"""
                    SELECT 
                        rowid as id,
                        [PlanID] as plan_id,
                        [Timestamp] as timestamp,
                        [สาขา] as branch,
                        [SC] as sc,
                        [วันที่เยี่ยม_clean] as visit_date,
                        [ประเภทลูกค้า] as customer_type,
                        [ชื่อบริษัท] as company_name,
                        [ประเภทธุรกิจ] as business_type,
                        [สถานะ] as status,
                        [จำนวนคัน_clean] as qty,
                        [เวลาคาดว่าจะซื้อ] as expected_time,
                        [เบอร์โทร] as phone
                    FROM visits
                    {where_str}
                    ORDER BY {sort_col} {sort_order}
                    LIMIT ? OFFSET ?
                """
                cursor.execute(sql_select, values + [limit, offset])
                records = [dict(r) for r in cursor.fetchall()]

                self.send_json_response({
                    'visits': records,
                    'total': total_records,
                    'page': page,
                    'limit': limit
                })

            elif path == '/api/visit_details':
                row_id = params.get('id', [None])[0]
                if not row_id:
                    self.send_error_response(400, "Missing visit ID")
                    return
                
                cursor.execute("SELECT * FROM visits WHERE rowid = ?", (row_id,))
                row = cursor.fetchone()
                if row:
                    data = dict(row)
                    # Return all data, frontend will handle the formatting/grouping
                    self.send_json_response(data)
                else:
                    self.send_error_response(404, "Visit plan not found")

            else:
                self.send_error_response(404, "API endpoint not found")

            conn.close()
        except Exception as e:
            self.send_error_response(500, f"Database/Server error: {str(e)}")

    def build_where_clause(self, params):
        where_clauses = []
        values = []
        
        if 'search' in params and params['search'][0]:
            search_val = f"%{params['search'][0]}%"
            where_clauses.append("([ชื่อบริษัท] LIKE ? OR [SC] LIKE ? OR [PlanID] LIKE ? OR [ประเภทธุรกิจ] LIKE ? OR [จังหวัด] LIKE ? OR [อำเภอ] LIKE ? OR [ตำบล] LIKE ?)")
            values.extend([search_val] * 7)
            
        if 'branch' in params and params['branch'][0]:
            where_clauses.append("[สาขา] = ?")
            values.append(params['branch'][0])
            
        if 'sc' in params and params['sc'][0]:
            where_clauses.append("[SC] = ?")
            values.append(params['sc'][0])
            
        if 'status' in params and params['status'][0]:
            where_clauses.append("[สถานะ] = ?")
            values.append(params['status'][0])
            
        if 'business_type' in params and params['business_type'][0]:
            where_clauses.append("[ประเภทธุรกิจ] = ?")
            values.append(params['business_type'][0])
            
        if 'date_start' in params and params['date_start'][0]:
            where_clauses.append("[วันที่เยี่ยม_clean] >= ?")
            values.append(params['date_start'][0])
            
        if 'date_end' in params and params['date_end'][0]:
            where_clauses.append("[วันที่เยี่ยม_clean] <= ?")
            values.append(params['date_end'][0])
            
        where_str = ""
        if where_clauses:
            where_str = " WHERE " + " AND ".join(where_clauses)
            
        return where_str, values

    def send_json_response(self, data):
        content = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', len(content))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(content)

    def send_error_response(self, code, message):
        response = {'error': message}
        content = json.dumps(response, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', len(content))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(content)

if __name__ == '__main__':
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("", PORT), CorporateAPIHandler) as httpd:
        print(f"Sala Corporate Dashboard running at http://localhost:{PORT}")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nShutting down server.")
