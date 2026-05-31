// Google Sheets Export CSV URL (Allows direct CORS fetches in browser)
const SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/1GswjudCXoihmGcyHVyrcOGktVaOp3ouE_Zv95wJvsy0/export?format=csv&gid=0';

// Global App State
const state = {
    allData: [], // Stores all records parsed from Google Sheets
    filters: {
        search: '',
        date_start: '',
        date_end: '',
        branch: '',
        sc: '',
        status: '',
        business_type: ''
    },
    pagination: {
        page: 1,
        limit: 25,
        sort: 'date',
        order: 'desc'
    }
};

// Chart instances
let monthlyChart = null;
let branchChart = null;
let businessChart = null;
let scChart = null;

// Debounce timer for search input
let searchDebounceTimer = null;

// Initialize Dashboard
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    setupEventListeners();
    fetchAndProcessData(); // Fetch live data on load
});

// Theme Management (Light / Dark Mode)
function initTheme() {
    const savedTheme = localStorage.getItem('theme') || 'dark';
    const toggler = document.getElementById('theme-toggler');
    const sunIcon = document.getElementById('sun-icon');
    const moonIcon = document.getElementById('moon-icon');
    
    if (savedTheme === 'light') {
        document.body.classList.add('light-mode');
        sunIcon.classList.add('active');
        moonIcon.classList.remove('active');
    } else {
        sunIcon.classList.remove('active');
        moonIcon.classList.add('active');
    }
    
    toggler.addEventListener('click', () => {
        document.body.classList.toggle('light-mode');
        const activeTheme = document.body.classList.contains('light-mode') ? 'light' : 'dark';
        localStorage.setItem('theme', activeTheme);
        
        if (activeTheme === 'light') {
            sunIcon.classList.add('active');
            moonIcon.classList.remove('active');
        } else {
            sunIcon.classList.remove('active');
            moonIcon.classList.add('active');
        }
        
        // Re-render charts with correct theme colors
        refreshChartsData();
    });
}

function getThemeColors() {
    const isLight = document.body.classList.contains('light-mode');
    return {
        text: isLight ? '#475569' : '#94a3b8',
        grid: isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.06)',
        tooltipBg: isLight ? '#ffffff' : '#0f1422',
        tooltipText: isLight ? '#0f172a' : '#f8fafc',
        tooltipBorder: isLight ? '#cbd5e1' : 'rgba(255, 255, 255, 0.08)',
        palette: [
            'rgba(59, 130, 246, 0.85)',   // Blue
            'rgba(249, 115, 22, 0.85)',   // Orange
            'rgba(16, 185, 129, 0.85)',   // Green
            'rgba(139, 92, 246, 0.85)',  // Purple
            'rgba(6, 182, 212, 0.85)',    // Cyan
            'rgba(236, 72, 153, 0.85)',   // Pink
            'rgba(234, 179, 8, 0.85)',    // Yellow
            'rgba(100, 116, 139, 0.85)'   // Slate
        ],
        paletteBorders: [
            '#3b82f6', '#f97316', '#10b981', '#8b5cf6', '#06b6d4', '#ec4899', '#eab308', '#64748b'
        ]
    };
}

// Fetch and parse data from Google Sheets CSV
async function fetchAndProcessData() {
    const btnSync = document.getElementById('btn-sync-sheet');
    const statusText = document.getElementById('data-status-text');
    const badge = document.getElementById('data-status-badge');
    
    // Set UI to loading state
    setLoadingState(true);
    if (btnSync) {
        btnSync.classList.add('spinning');
        btnSync.querySelector('span').textContent = 'กำลังโหลดข้อมูล...';
    }
    if (statusText) statusText.textContent = 'กำลังโหลดข้อมูลจาก Google Sheets...';
    if (badge) {
        badge.style.backgroundColor = 'rgba(245, 158, 11, 0.1)';
        badge.style.borderColor = 'rgba(245, 158, 11, 0.2)';
        badge.style.color = 'var(--warning)';
    }
    
    try {
        // Use PapaParse to download and parse CSV directly from Google Sheets
        Papa.parse(SHEET_CSV_URL, {
            download: true,
            header: false,
            skipEmptyLines: true,
            error: function(err) {
                throw new Error(err);
            },
            complete: function(results) {
                try {
                    const data = results.data;
                    if (!data || data.length === 0) {
                        throw new Error('Google Sheet returned empty data.');
                    }
                    
                    const header = data[0];
                    const seenHeaders = {};
                    const cleanedHeader = [];
                    
                    // Clean duplicate column headers
                    header.forEach((h, idx) => {
                        let hClean = h ? h.trim() : "";
                        if (!hClean) hClean = `Unnamed_${idx}`;
                        
                        if (seenHeaders[hClean] !== undefined) {
                            cleanedHeader.push(`${hClean}_${idx}`);
                        } else {
                            seenHeaders[hClean] = idx;
                            cleanedHeader.push(hClean);
                        }
                    });
                    
                    // Map raw rows into clean JS objects
                    const parsedRecords = [];
                    const dataRows = data.slice(1);
                    
                    dataRows.forEach((row, rowIdx) => {
                        if (!row || row.length === 0 || (row.length === 1 && !row[0])) return;
                        
                        // Align row columns with header length
                        let paddedRow = [...row];
                        if (paddedRow.length < header.length) {
                            paddedRow = paddedRow.concat(Array(header.length - paddedRow.length).fill(""));
                        } else if (paddedRow.length > header.length) {
                            paddedRow = paddedRow.slice(0, header.length);
                        }
                        
                        const obj = {};
                        cleanedHeader.forEach((colName, colIdx) => {
                            obj[colName] = paddedRow[colIdx] ? paddedRow[colIdx].trim() : "";
                        });
                        
                        // Standardize specific dates and number fields on the fly
                        obj["วันที่เยี่ยม_clean"] = cleanDate(obj["วันที่เยี่ยม"]);
                        obj["วันที่ส่งมอบ_clean"] = cleanDate(obj["วันที่ส่งมอบ"]);
                        obj["วันที่ทำรายงาน_clean"] = cleanDate(obj["วันที่ทำรายงาน"]);
                        obj["วันที่นัดหมายครั้งถัดไป_clean"] = cleanDate(obj["วันที่นัดหมายครั้งถัดไป"]);
                        obj["จำนวนคัน_clean"] = cleanInt(obj["จำนวนคัน"]);
                        
                        // Assign local record ID
                        obj["id"] = rowIdx;
                        parsedRecords.push(obj);
                    });
                    
                    state.allData = parsedRecords;
                    
                    // Populate filter drop-downs and refresh dashboard
                    buildFiltersDropdowns();
                    refreshDashboard();
                    
                    // Update sync badge status to successful
                    if (statusText) statusText.textContent = 'ซิงค์ข้อมูลล่าสุดสำเร็จ';
                    if (badge) {
                        badge.style.backgroundColor = 'rgba(16, 185, 129, 0.1)';
                        badge.style.borderColor = 'rgba(16, 185, 129, 0.2)';
                        badge.style.color = 'var(--success)';
                    }
                } catch (e) {
                    console.error('Error processing parsed CSV:', e);
                    handleSyncError(e);
                } finally {
                    setLoadingState(false);
                    if (btnSync) {
                        btnSync.classList.remove('spinning');
                        btnSync.querySelector('span').textContent = 'ซิงค์ข้อมูล Google Sheet';
                    }
                }
            }
        });
    } catch (error) {
        console.error('Failed to download Google Sheets CSV:', error);
        handleSyncError(error);
        setLoadingState(false);
        if (btnSync) {
            btnSync.classList.remove('spinning');
            btnSync.querySelector('span').textContent = 'ซิงค์ข้อมูล Google Sheet';
        }
    }
}

function handleSyncError(e) {
    const statusText = document.getElementById('data-status-text');
    const badge = document.getElementById('data-status-badge');
    if (statusText) statusText.textContent = 'ซิงค์ข้อมูลล้มเหลว';
    if (badge) {
        badge.style.backgroundColor = 'rgba(239, 68, 68, 0.1)';
        badge.style.borderColor = 'rgba(239, 68, 68, 0.2)';
        badge.style.color = 'var(--danger)';
    }
    alert('ไม่สามารถดึงข้อมูลจาก Google Sheets ได้: ' + e.message);
}

// Clean date strings to standard ISO date YYYY-MM-DD
function cleanDate(dateStr) {
    if (!dateStr) return null;
    const invalidVals = ["ไม่ระบุ", "0", "no", "00", "0000-00-00", ""];
    const trimmed = dateStr.trim();
    if (invalidVals.includes(trimmed)) return null;
    
    // Strip time parts if exists
    const datePart = trimmed.split(/[\s,]+/)[0];
    
    try {
        // Handle D/M/YYYY or DD/MM/YYYY
        const parts = datePart.split('/');
        if (parts.length === 3) {
            const day = parseInt(parts[0], 10);
            const month = parseInt(parts[1], 10);
            let year = parseInt(parts[2], 10);
            
            // Normalize 2-digit or 4-digit years
            if (year < 50) year += 2000;
            else if (year < 100) year += 1900;
            
            if (!isNaN(day) && !isNaN(month) && !isNaN(year)) {
                return `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
            }
        }
    } catch (e) {}
    
    // Handle standard ISO YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
        return datePart;
    }
    
    return null;
}

// Clean numeric strings to integer
function cleanInt(valStr) {
    if (!valStr) return 0;
    const invalidVals = ["ไม่ระบุ", "0", "no", ""];
    const trimmed = valStr.trim();
    if (invalidVals.includes(trimmed)) return 0;
    
    const cleaned = trimmed.replace(/[^\d\-]/g, '');
    if (!cleaned) return 0;
    const val = parseInt(cleaned, 10);
    return isNaN(val) ? 0 : val;
}

// Build dynamic dropdown options based on current database records
function buildFiltersDropdowns() {
    const branches = new Set();
    const scs = new Set();
    const statuses = new Set();
    const businessTypes = new Set();
    
    state.allData.forEach(row => {
        if (row["สาขา"]) branches.add(row["สาขา"]);
        if (row["SC"]) scs.add(row["SC"]);
        if (row["สถานะ"]) statuses.add(row["สถานะ"]);
        if (row["ประเภทธุรกิจ"]) businessTypes.add(row["ประเภทธุรกิจ"]);
    });
    
    populateDropdown('filter-branch', Array.from(branches).sort());
    populateDropdown('filter-sc', Array.from(scs).sort());
    populateDropdown('filter-business', Array.from(businessTypes).sort());
    populateDropdown('filter-status', Array.from(statuses).sort());
}

function populateDropdown(id, items) {
    const select = document.getElementById(id);
    if (!select) return;
    
    // Keep current selection if valid
    const currentVal = select.value;
    select.innerHTML = '<option value="">ทั้งหมด</option>';
    
    items.forEach(item => {
        if (!item) return;
        const opt = document.createElement('option');
        opt.value = item;
        opt.textContent = item;
        if (item === currentVal) opt.selected = true;
        select.appendChild(opt);
    });
}

// Date formatter helper
function formatDate(dateStr) {
    if (!dateStr) return '-';
    try {
        const date = new Date(dateStr);
        if (isNaN(date.getTime())) return dateStr;
        return date.toLocaleDateString('th-TH', {
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        });
    } catch (e) {
        return dateStr;
    }
}

// Filter dataset dynamically in-memory based on app state
function getFilteredData() {
    return state.allData.filter(row => {
        // 1. General search filter
        if (state.filters.search) {
            const query = state.filters.search.toLowerCase();
            const searchableText = [
                row["ชื่อบริษัท"],
                row["SC"],
                row["PlanID"],
                row["ประเภทธุรกิจ"],
                row["จังหวัด"],
                row["อำเภอ"],
                row["ตำบล"]
            ].join(' ').toLowerCase();
            
            if (!searchableText.includes(query)) return false;
        }
        
        // 2. Exact match filters
        if (state.filters.branch && row["สาขา"] !== state.filters.branch) return false;
        if (state.filters.sc && row["SC"] !== state.filters.sc) return false;
        if (state.filters.status && row["สถานะ"] !== state.filters.status) return false;
        if (state.filters.business_type && row["ประเภทธุรกิจ"] !== state.filters.business_type) return false;
        
        // 3. Date range filters
        if (state.filters.date_start && (!row["วันที่เยี่ยม_clean"] || row["วันที่เยี่ยม_clean"] < state.filters.date_start)) return false;
        if (state.filters.date_end && (!row["วันที่เยี่ยม_clean"] || row["วันที่เยี่ยม_clean"] > state.filters.date_end)) return false;
        
        return true;
    });
}

// Setup Event Listeners
function setupEventListeners() {
    // Dropdowns and Date inputs change handlers
    const filterIds = [
        'filter-branch', 'filter-sc', 'filter-business', 
        'filter-status', 'filter-date-start', 'filter-date-end'
    ];
    
    filterIds.forEach(id => {
        const elem = document.getElementById(id);
        if (elem) {
            elem.addEventListener('change', (e) => {
                const key = id.replace('filter-', '').replace(/-/g, '_');
                state.filters[key] = e.target.value;
                state.pagination.page = 1; // Reset to page 1 on filter changes
                refreshDashboard();
            });
        }
    });

    // Search Input Debouncing
    const searchInput = document.getElementById('filter-search');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            clearTimeout(searchDebounceTimer);
            searchDebounceTimer = setTimeout(() => {
                state.filters.search = e.target.value;
                state.pagination.page = 1;
                refreshDashboard();
            }, 300);
        });
    }

    // Clear Filters Button
    const btnClear = document.getElementById('btn-clear-filters');
    if (btnClear) {
        btnClear.addEventListener('click', () => {
            for (const key in state.filters) {
                state.filters[key] = '';
            }
            state.pagination.page = 1;
            
            if (searchInput) searchInput.value = '';
            filterIds.forEach(id => {
                const elem = document.getElementById(id);
                if (elem) elem.value = '';
            });
            
            refreshDashboard();
        });
    }

    // Limit Selector
    const limitSelector = document.getElementById('table-limit');
    if (limitSelector) {
        limitSelector.addEventListener('change', (e) => {
            state.pagination.limit = parseInt(e.target.value);
            state.pagination.page = 1;
            refreshVisitsTableOnly();
        });
    }

    // Table Column Headers click for sorting
    const tableHeaders = document.querySelectorAll('.data-table th.sortable');
    tableHeaders.forEach(th => {
        th.addEventListener('click', () => {
            const sortKey = th.getAttribute('data-sort');
            
            if (state.pagination.sort === sortKey) {
                state.pagination.order = state.pagination.order === 'desc' ? 'asc' : 'desc';
            } else {
                state.pagination.sort = sortKey;
                state.pagination.order = 'desc';
            }
            
            // Update sort icon classes
            tableHeaders.forEach(header => {
                const icon = header.querySelector('i');
                if (header.getAttribute('data-sort') === sortKey) {
                    icon.className = state.pagination.order === 'desc' ? 'fa-solid fa-sort-down' : 'fa-solid fa-sort-up';
                } else {
                    icon.className = 'fa-solid fa-sort';
                }
            });
            
            state.pagination.page = 1;
            refreshVisitsTableOnly();
        });
    });

    // Manual Sync Button
    const btnSync = document.getElementById('btn-sync-sheet');
    if (btnSync) {
        btnSync.addEventListener('click', fetchAndProcessData);
    }

    // Modal Close
    const modal = document.getElementById('details-modal');
    const btnCloseModal = document.getElementById('btn-close-modal');
    const btnCloseModalFooter = document.getElementById('btn-close-modal-footer');
    
    const closeModalFunc = () => {
        modal.classList.remove('show');
    };

    if (btnCloseModal) btnCloseModal.addEventListener('click', closeModalFunc);
    if (btnCloseModalFooter) btnCloseModalFooter.addEventListener('click', closeModalFunc);
    
    window.addEventListener('click', (e) => {
        if (e.target === modal) closeModalFunc();
    });
}

// Refresh Dashboard metrics, charts, and tables
function refreshDashboard() {
    const filteredData = getFilteredData();
    refreshStats(filteredData);
    refreshChartsData(filteredData);
    refreshVisitsTable(filteredData);
}

function refreshVisitsTableOnly() {
    const filteredData = getFilteredData();
    refreshVisitsTable(filteredData);
}

function setLoadingState(isLoading) {
    const elements = ['kpi-visits', 'kpi-active-leads', 'kpi-cars', 'kpi-won-rate'];
    elements.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            if (isLoading) el.classList.add('loading-skeleton');
            else el.classList.remove('loading-skeleton');
        }
    });
}

// Compute and render KPI metrics cards
function refreshStats(filteredData) {
    const totalVisits = filteredData.length;
    let activeLeads = 0;
    let closedWon = 0;
    let totalCars = 0;
    
    filteredData.forEach(row => {
        const status = row["สถานะ"] || "";
        if (status.includes('รอดำเนินการ') || status.includes('กำลังติดตาม') || status.includes('นำเสนอ') || status.includes('รอ')) {
            activeLeads++;
        }
        if (status.includes('ปิดการขาย') || status.includes('ส่งมอบ')) {
            closedWon++;
        }
        totalCars += row["จำนวนคัน_clean"] || 0;
    });
    
    const wonRate = totalVisits > 0 ? (closedWon / totalVisits * 100).toFixed(1) : "0.0";
    
    // Animate numbers
    animateNumber('kpi-visits', totalVisits, ' ครั้ง');
    animateNumber('kpi-active-leads', activeLeads, ' ราย');
    animateNumber('kpi-cars', totalCars, ' คัน');
    
    const rateEl = document.getElementById('kpi-won-rate');
    if (rateEl) {
        rateEl.textContent = wonRate + '%';
    }
    
    const subTextEl = document.getElementById('kpi-won-subtext');
    if (subTextEl) {
        subTextEl.textContent = `ปิดการขายสำเร็จ ${closedWon.toLocaleString()} จาก ${totalVisits.toLocaleString()} แผน`;
    }
}

function animateNumber(elementId, targetValue, suffix = '') {
    const el = document.getElementById(elementId);
    if (!el) return;
    
    const startValue = 0;
    const duration = 600; // ms
    const startTime = performance.now();
    
    function update(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        
        // Easing function (easeOutQuad)
        const ease = progress * (2 - progress);
        const currentValue = Math.round(startValue + (targetValue - startValue) * ease);
        
        el.innerHTML = currentValue.toLocaleString() + ` <span class="unit">${suffix}</span>`;
        
        if (progress < 1) {
            requestAnimationFrame(update);
        }
    }
    
    requestAnimationFrame(update);
}

// Generate data groupings and draw charts
function refreshChartsData(filteredData) {
    const colors = getThemeColors();

    // 1. Monthly visits & car requests trend
    const monthlyGroups = {};
    filteredData.forEach(row => {
        const date = row["วันที่เยี่ยม_clean"];
        if (date) {
            const monthKey = date.substring(0, 7); // Format: YYYY-MM
            if (!monthlyGroups[monthKey]) {
                monthlyGroups[monthKey] = { visits: 0, cars: 0 };
            }
            monthlyGroups[monthKey].visits += 1;
            monthlyGroups[monthKey].cars += row["จำนวนคัน_clean"] || 0;
        }
    });
    
    const monthlySortedKeys = Object.keys(monthlyGroups).sort();
    const monthlyLabels = monthlySortedKeys.map(key => {
        const [year, month] = key.split('-');
        const monthNames = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
        return `${monthNames[parseInt(month) - 1]} ${parseInt(year) + 543}`; // Thai BE year
    });
    const monthlyVisits = monthlySortedKeys.map(k => monthlyGroups[k].visits);
    const monthlyCars = monthlySortedKeys.map(k => monthlyGroups[k].cars);

    if (monthlyChart) monthlyChart.destroy();
    const ctxMonthly = document.getElementById('chart-monthly').getContext('2d');
    const gradient = ctxMonthly.createLinearGradient(0, 0, 0, 300);
    gradient.addColorStop(0, 'rgba(59, 130, 246, 0.35)');
    gradient.addColorStop(1, 'rgba(59, 130, 246, 0)');

    monthlyChart = new Chart(ctxMonthly, {
        type: 'line',
        data: {
            labels: monthlyLabels.length > 0 ? monthlyLabels : ['ไม่มีข้อมูล'],
            datasets: [
                {
                    label: 'จำนวนการเข้าพบ (ครั้ง)',
                    data: monthlyVisits.length > 0 ? monthlyVisits : [0],
                    borderColor: colors.paletteBorders[0],
                    backgroundColor: gradient,
                    borderWidth: 3,
                    fill: true,
                    tension: 0.35,
                    pointBackgroundColor: colors.paletteBorders[0],
                    pointHoverRadius: 6,
                    yAxisID: 'y'
                },
                {
                    label: 'ความต้องการรถยนต์ (คัน)',
                    data: monthlyCars.length > 0 ? monthlyCars : [0],
                    borderColor: colors.paletteBorders[1],
                    backgroundColor: 'rgba(249, 115, 22, 0.05)',
                    borderWidth: 2,
                    borderDash: [5, 5],
                    fill: false,
                    tension: 0.35,
                    pointBackgroundColor: colors.paletteBorders[1],
                    pointHoverRadius: 5,
                    yAxisID: 'y1'
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { labels: { color: colors.text } },
                tooltip: {
                    backgroundColor: colors.tooltipBg,
                    titleColor: colors.tooltipText,
                    bodyColor: colors.tooltipText,
                    borderColor: colors.tooltipBorder,
                    borderWidth: 1
                }
            },
            scales: {
                x: {
                    grid: { color: colors.grid },
                    ticks: { color: colors.text }
                },
                y: {
                    type: 'linear',
                    display: true,
                    position: 'left',
                    grid: { color: colors.grid },
                    ticks: { color: colors.text, precision: 0 },
                    title: { display: true, text: 'การเข้าพบ (ครั้ง)', color: colors.text }
                },
                y1: {
                    type: 'linear',
                    display: true,
                    position: 'right',
                    grid: { drawOnChartArea: false },
                    ticks: { color: colors.text, precision: 0 },
                    title: { display: true, text: 'ความต้องการซื้อ (คัน)', color: colors.text }
                }
            }
        }
    });

    // 2. Branch breakdown
    const branchGroups = {};
    filteredData.forEach(row => {
        const b = row["สาขา"] || "ไม่ระบุ";
        branchGroups[b] = (branchGroups[b] || 0) + 1;
    });
    
    const branchLabels = Object.keys(branchGroups);
    const branchVisits = Object.values(branchGroups);

    if (branchChart) branchChart.destroy();
    const ctxBranch = document.getElementById('chart-branch').getContext('2d');
    branchChart = new Chart(ctxBranch, {
        type: 'doughnut',
        data: {
            labels: branchLabels.length > 0 ? branchLabels : ['ไม่มีข้อมูล'],
            datasets: [{
                data: branchVisits.length > 0 ? branchVisits : [0],
                backgroundColor: colors.palette,
                borderColor: colors.tooltipBg,
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { color: colors.text, boxWidth: 12, padding: 15 }
                },
                tooltip: {
                    backgroundColor: colors.tooltipBg,
                    titleColor: colors.tooltipText,
                    bodyColor: colors.tooltipText,
                    borderColor: colors.tooltipBorder,
                    borderWidth: 1,
                    callbacks: {
                        label: function(context) {
                            const val = context.parsed;
                            const total = context.dataset.data.reduce((a, b) => a + b, 0);
                            const pct = total > 0 ? ((val / total) * 100).toFixed(1) : 0;
                            return ` เข้าพบ: ${val} ครั้ง (${pct}%)`;
                        }
                    }
                }
            }
        }
    });

    // 3. Business Type breakdown
    const bizGroups = {};
    filteredData.forEach(row => {
        const biz = row["ประเภทธุรกิจ"] || "ไม่ระบุ";
        bizGroups[biz] = (bizGroups[biz] || 0) + 1;
    });
    
    const bizSorted = Object.entries(bizGroups)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
        
    const bizLabels = bizSorted.map(x => x[0]);
    const bizCounts = bizSorted.map(x => x[1]);

    if (businessChart) businessChart.destroy();
    const ctxBiz = document.getElementById('chart-business').getContext('2d');
    businessChart = new Chart(ctxBiz, {
        type: 'bar',
        data: {
            labels: bizLabels.length > 0 ? bizLabels : ['ไม่มีข้อมูล'],
            datasets: [{
                data: bizCounts.length > 0 ? bizCounts : [0],
                backgroundColor: colors.palette[2],
                borderRadius: 5
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: colors.tooltipBg,
                    titleColor: colors.tooltipText,
                    bodyColor: colors.tooltipText,
                    borderColor: colors.tooltipBorder,
                    borderWidth: 1
                }
            },
            scales: {
                x: {
                    grid: { color: colors.grid },
                    ticks: { color: colors.text, precision: 0 }
                },
                y: {
                    grid: { display: false },
                    ticks: { color: colors.text }
                }
            }
        }
    });

    // 4. SC Performance
    const scGroups = {};
    filteredData.forEach(row => {
        const sc = row["SC"] || "ไม่ระบุ";
        if (!scGroups[sc]) {
            scGroups[sc] = { visits: 0, cars: 0 };
        }
        scGroups[sc].visits += 1;
        scGroups[sc].cars += row["จำนวนคัน_clean"] || 0;
    });
    
    const scSorted = Object.entries(scGroups)
        .sort((a, b) => b[1].visits - a[1].visits)
        .slice(0, 15);
        
    const scLabels = scSorted.map(x => x[0]);
    const scVisits = scSorted.map(x => x[1].visits);
    const scCars = scSorted.map(x => x[1].cars);

    if (scChart) scChart.destroy();
    const ctxSc = document.getElementById('chart-sc').getContext('2d');
    scChart = new Chart(ctxSc, {
        type: 'bar',
        data: {
            labels: scLabels.length > 0 ? scLabels : ['ไม่มีข้อมูล'],
            datasets: [
                {
                    label: 'จำนวนเข้าพบ (ครั้ง)',
                    data: scVisits.length > 0 ? scVisits : [0],
                    backgroundColor: colors.palette[3],
                    borderRadius: 5
                },
                {
                    label: 'ความต้องการรถ (คัน)',
                    data: scCars.length > 0 ? scCars : [0],
                    backgroundColor: colors.palette[0],
                    borderRadius: 5
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { labels: { color: colors.text } },
                tooltip: {
                    backgroundColor: colors.tooltipBg,
                    titleColor: colors.tooltipText,
                    bodyColor: colors.tooltipText,
                    borderColor: colors.tooltipBorder,
                    borderWidth: 1
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: colors.text }
                },
                y: {
                    grid: { color: colors.grid },
                    ticks: { color: colors.text, precision: 0 }
                }
            }
        }
    });
}

// Helpers for badges
function getStatusBadge(statusStr) {
    if (!statusStr) return '-';
    
    statusStr = statusStr.trim();
    if (statusStr.includes('ส่งมอบ') || statusStr.includes('ปิดการขาย')) {
        return `<span class="badge badge-success"><i class="fa-solid fa-circle-check"></i> ${statusStr}</span>`;
    } else if (statusStr.includes('ยกเลิก') || statusStr.includes('พลาด')) {
        return `<span class="badge badge-danger"><i class="fa-solid fa-circle-xmark"></i> ${statusStr}</span>`;
    } else if (statusStr.includes('กำลังติดตาม') || statusStr.includes('นำเสนอ')) {
        return `<span class="badge badge-info"><i class="fa-solid fa-arrows-spin"></i> ${statusStr}</span>`;
    } else if (statusStr.includes('รอ')) {
        return `<span class="badge badge-warning"><i class="fa-solid fa-clock"></i> ${statusStr}</span>`;
    } else {
        return `<span class="badge badge-secondary">${statusStr}</span>`;
    }
}

// Render paginated and sorted list inside table
function refreshVisitsTable(filteredData) {
    const tbody = document.getElementById('table-rows');
    tbody.innerHTML = '';
    
    // Sort logic
    const sortCol = state.pagination.sort;
    const sortOrder = state.pagination.order;
    
    const sortMapping = {
        'date': 'วันที่เยี่ยม_clean',
        'qty': 'จำนวนคัน_clean',
        'branch': 'สาขา',
        'sc': 'SC',
        'status': 'สถานะ',
        'company': 'ชื่อบริษัท',
        'plan_id': 'PlanID'
    };
    
    const field = sortMapping[sortCol] || 'วันที่เยี่ยม_clean';
    
    const sortedData = [...filteredData].sort((a, b) => {
        let valA = a[field];
        let valB = b[field];
        
        // Handle null values
        if (valA === null || valA === undefined) valA = '';
        if (valB === null || valB === undefined) valB = '';
        
        // Type comparison
        if (typeof valA === 'number' && typeof valB === 'number') {
            return sortOrder === 'asc' ? valA - valB : valB - valA;
        } else {
            // String comparison
            return sortOrder === 'asc' 
                ? String(valA).localeCompare(String(valB), 'th')
                : String(valB).localeCompare(String(valA), 'th');
        }
    });
    
    // Paginate logic
    const total = sortedData.length;
    const limit = state.pagination.limit;
    const page = state.pagination.page;
    const offset = (page - 1) * limit;
    
    const pageData = sortedData.slice(offset, offset + limit);
    
    if (total === 0) {
        tbody.innerHTML = `<tr><td colspan="10" class="text-center" style="padding: 3rem; color: var(--text-secondary);">
            <i class="fa-solid fa-folder-open" style="font-size: 2.5rem; margin-bottom: 1rem; display: block; color: var(--text-muted);"></i>
            ไม่พบข้อมูลแผนการเข้าพบที่ระบุ
        </td></tr>`;
        
        document.getElementById('pagination-info').textContent = 'กำลังแสดงรายการที่ 0 ถึง 0 จากทั้งหมด 0 รายการ';
        document.getElementById('pagination-controls').innerHTML = '';
        return;
    }
    
    // Inject page rows
    pageData.forEach(visit => {
        const tr = document.createElement('tr');
        
        tr.innerHTML = `
            <td><strong>${visit.PlanID || '-'}</strong></td>
            <td>${formatDate(visit.วันที่เยี่ยม_clean)}</td>
            <td><strong>${visit.ชื่อบริษัท || '-'}</strong></td>
            <td>${visit.สาขา || '-'}</td>
            <td>${visit.SC || '-'}</td>
            <td>${visit.ประเภทธุรกิจ || '-'}</td>
            <td>${visit.จำนวนคัน_clean || '-'}</td>
            <td>${visit.เวลาคาดว่าจะซื้อ || '-'}</td>
            <td>${getStatusBadge(visit.สถานะ)}</td>
            <td>
                <button class="btn-view-details" data-id="${visit.id}">
                    <i class="fa-solid fa-eye"></i> ดูข้อมูล
                </button>
            </td>
        `;
        tbody.appendChild(tr);
    });

    // Bind Details buttons
    document.querySelectorAll('.btn-view-details').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = parseInt(btn.getAttribute('data-id'), 10);
            showVisitDetails(id);
        });
    });

    // Update pagination labels
    const startIdx = offset + 1;
    const endIdx = Math.min(offset + pageData.length, total);
    document.getElementById('pagination-info').textContent = `กำลังแสดงรายการที่ ${startIdx.toLocaleString()} ถึง ${endIdx.toLocaleString()} จากทั้งหมด ${total.toLocaleString()} รายการ`;
    
    // Draw buttons
    renderPaginationControls(total);
}

// Pagination Controls builder
function renderPaginationControls(totalRecords) {
    const totalPages = Math.ceil(totalRecords / state.pagination.limit);
    const container = document.getElementById('pagination-controls');
    container.innerHTML = '';
    
    if (totalPages <= 1) return;
    
    const curPage = state.pagination.page;
    
    const createBtn = (page, text, isDisabled = false, isActive = false) => {
        const btn = document.createElement('button');
        btn.className = `page-btn ${isActive ? 'active' : ''}`;
        btn.innerHTML = text;
        btn.disabled = isDisabled;
        if (!isDisabled && !isActive) {
            btn.addEventListener('click', () => {
                state.pagination.page = page;
                refreshVisitsTableOnly();
            });
        }
        return btn;
    };

    // First and Prev
    container.appendChild(createBtn(1, '<i class="fa-solid fa-angles-left"></i>', curPage === 1));
    container.appendChild(createBtn(curPage - 1, '<i class="fa-solid fa-angle-left"></i>', curPage === 1));

    // Dynamic numeric pages layout
    let startPage = Math.max(1, curPage - 2);
    let endPage = Math.min(totalPages, curPage + 2);
    
    if (startPage > 1) {
        container.appendChild(createBtn(1, '1'));
        if (startPage > 2) {
            const dot = document.createElement('span');
            dot.textContent = '...';
            dot.style.padding = '0 0.5rem';
            container.appendChild(dot);
        }
    }
    
    for (let p = startPage; p <= endPage; p++) {
        container.appendChild(createBtn(p, p.toString(), false, p === curPage));
    }
    
    if (endPage < totalPages) {
        if (endPage < totalPages - 1) {
            const dot = document.createElement('span');
            dot.textContent = '...';
            dot.style.padding = '0 0.5rem';
            container.appendChild(dot);
        }
        container.appendChild(createBtn(totalPages, totalPages.toString()));
    }

    // Next and Last
    container.appendChild(createBtn(curPage + 1, '<i class="fa-solid fa-angle-right"></i>', curPage === totalPages));
    container.appendChild(createBtn(totalPages, '<i class="fa-solid fa-angles-right"></i>', curPage === totalPages));
}

// Show Visit logs details in modal dialog
function showVisitDetails(id) {
    const data = state.allData.find(x => x.id === id);
    if (!data) return;
    
    const modal = document.getElementById('details-modal');
    const content = document.getElementById('modal-details-content');
    
    // Address helper
    const address = [
        data["บ้านเลขที่"],
        data["หมู่"] ? `ม.${data["หมู่"]}` : '',
        data["ตำบล"] ? `ต.${data["ตำบล"]}` : '',
        data["อำเภอ"] ? `อ.${data["อำเภอ"]}` : '',
        data["จังหวัด"] ? `จ.${data["จังหวัด"]}` : ''
    ].filter(val => val && val !== 'ไม่ระบุ' && val !== '-').join(' ');

    // Categorized fields for easy reading
    const categories = {
        "🏢 ข้อมูลบริษัทและข้อมูลการติดต่อ (Company Profile)": {
            "รหัสแผนงาน (PlanID)": data["PlanID"],
            "ชื่อบริษัท / ร้านค้า": data["ชื่อบริษัท"],
            "ประเภทลูกค้า": data["ประเภทลูกค้า"],
            "ประเภทธุรกิจ": data["ประเภทธุรกิจ"],
            "รายละเอียดธุรกิจ": data["รายละเอียดธุรกิจ"],
            "ชื่อผู้ติดต่อหลัก": data["ชื่อผู้ติดต่อ"] || data["ผู้มีอำนาจ"],
            "ตำแหน่งผู้ติดต่อ": data["ตำแหน่งผู้ติดต่อ"],
            "เบอร์โทรหลัก": data["เบอร์โทร"] || data["เบอร์ผู้ติดต่อ"],
            "อำนาจการตัดสินใจ": data["อำนาจการตัดสินใจ"] || data["อำนาจตัดสินใจ"],
            "ที่อยู่สถานประกอบการ": address || '-'
        },
        "🚚 ข้อมูลการใช้รถในปัจจุบัน (Current Corporate Fleet)": {
            "จำนวนรถยนต์ในบริษัท": data["จำนวนรถในบริษัท"] ? `${data["จำนวนรถในบริษัท"]} คัน` : '-',
            "ยี่ห้อหลักที่ใช้": data["ยี่ห้อหลักที่ใช้"],
            "อายุรถเฉลี่ย": data["อายุรถเฉลี่ย"] ? `${data["อายุรถเฉลี่ย"]} ปี` : '-',
            "อายุรถเก่าที่สุด": data["อายุรถเก่าสุด"] ? `${data["อายุรถเก่าสุด"]} ปี` : '-',
            "รูปแบบการครอบครอง": data["รูปแบบการครอบครอง"],
            "นโยบายการเปลี่ยนรถ": data["นโยบายเปลี่ยนรถ"],
            "อุปกรณ์เสริมเดิม / คอก / ตู้": data["อุปกรณ์เสริมเดิม"],
            "ปัญหาที่พบเกี่ยวกับตัวรถ": data["ปัญหาที่พบ"],
            "สิ่งที่ชอบในรถคันเดิม": data["สิ่งที่ชอบคันเดิม"]
        },
        "📋 ลักษณะงานขนส่ง (Logistics & Fleet Usage)": {
            "สินค้าที่บรรทุกหลัก": data["สินค้าที่บรรทุก"],
            "น้ำหนักที่บรรทุกทั่วไป": data["น้ำหนักบรรทุก"],
            "เส้นทางวิ่งขนส่ง": data["เส้นทางวิ่ง"],
            "ระยะทางวิ่งเฉลี่ยต่อวัน": data["ระยะทางต่อวัน"] ? `${data["ระยะทางต่อวัน"]} กม.` : '-',
            "พนักงานขับรถ (ผู้ขับขี่)": data["ผู้ขับขี่"],
            "ความต้องการเพิ่มเติมอื่นๆ": data["ความต้องการลูกค้า"]
        },
        "🤝 ข้อมูลความสนใจซื้อและการจอง (Lead Interests & Deal status)": {
            "จำนวนรถที่สนใจซื้อ": data["จำนวนคัน_clean"] ? `${data["จำนวนคัน_clean"]} คัน` : '-',
            "ระยะเวลาคาดว่าจะจัดซื้อ": data["เวลาคาดว่าจะซื้อ"],
            "รูปแบบการจัดซื้อ (การจ่ายเงิน)": data["รูปแบบจัดซื้อ"],
            "สเปครถใหม่ที่ต้องการ": data["สเปครถใหม่"],
            "เปรียบเทียบแบรนด์คู่แข่ง": data["แบรนด์คู่แข่ง"],
            "ปัจจัยหลักในการตัดสินใจ": data["ปัจจัยตัดสินใจ"],
            "เลขที่ใบจอง": data["เลขที่ใบจอง"],
            "วันที่ส่งมอบ": formatDate(data["วันที่ส่งมอบ_clean"]),
            "สาเหตุการพลาดดีล (กรณีพลาด)": data["สาเหตุที่พลาด"],
            "สถานะการติดตามงาน": data["สถานะ"]
        },
        "📝 บันทึกประวัติและผลการติดตามของ SC (Sales Tracking Logs)": {
            "ที่ปรึกษาการขาย (SC)": data["SC"],
            "สาขาที่ดูแล": data["สาขา"],
            "ที่มาของลูกค้าองค์กร": data["ที่มา"],
            "วันที่เข้าพบลูกค้า": formatDate(data["วันที่เยี่ยม_clean"]),
            "วันที่รายงานข้อมูล": formatDate(data["วันที่ทำรายงาน_clean"]),
            "วันที่นัดหมายครั้งถัดไป": formatDate(data["วันที่นัดหมายครั้งถัดไป_clean"]),
            "ประเด็นติดตามผล": data["ติดตามผล"],
            "บันทึกรายละเอียดเซลส์": data["บันทึกของเซลส์"],
            "บันทึกความคืบหน้าของทีม": data["บันทึกความคืบหน้า"],
            "Timestamp เข้าระบบ": data["Timestamp"]
        }
    };

    let html = '';
    for (const [title, fields] of Object.entries(categories)) {
        // Remove empty or uninformative fields
        const validFields = Object.entries(fields).filter(([_, val]) => {
            return val && val !== '-' && val !== '' && val !== 'ไม่ระบุ' && val !== '0' && val !== '0 คัน' && val !== '0 ปี';
        });
        
        if (validFields.length === 0) continue;
        
        html += `
            <div class="detail-section">
                <h4 class="detail-section-title">${title}</h4>
                <div class="details-grid">
        `;
        
        validFields.forEach(([label, value]) => {
            const isFullWidth = label === "ที่อยู่สถานประกอบการ" || 
                                label === "ปัญหาที่พบเกี่ยวกับตัวรถ" || 
                                label === "ความต้องการเพิ่มเติมอื่นๆ" || 
                                label === "บันทึกความคืบหน้าของทีม" || 
                                label === "บันทึกรายละเอียดเซลส์" ||
                                label === "ประเด็นติดตามผล";
                                
            html += `
                <div class="detail-item ${isFullWidth ? 'full-width' : ''}">
                    <span class="detail-label">${label}</span>
                    <span class="detail-value">${value}</span>
                </div>
            `;
        });
        
        html += `
                </div>
            </div>
        `;
    }
    
    content.innerHTML = html;
    modal.classList.add('show');
}
