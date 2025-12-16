// Supabase Configuration
const SUPABASE_URL = 'https://xycksudnsvnjugshgcgo.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inh5Y2tzdWRuc3ZuanVnc2hnY2dvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjU3ODg0MjIsImV4cCI6MjA4MTM2NDQyMn0.DDPVaZwXhq5nXRVPnK_43748z6hI5qMe4Zd5ex2sOqs';
const USER_ID = 'prakhar';

const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let currentEditingTask = null;
let isSyncing = false;

// Set dates
const today = new Date();
const endDate = new Date(today);
endDate.setMonth(endDate.getMonth() + 12);

document.getElementById('startDate').textContent = today.toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });
document.getElementById('endDate').textContent = endDate.toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });

// Load progress from Supabase on page load
loadFromSupabase();

function setSyncStatus(status, isError = false) {
    const indicator = document.getElementById('syncIndicator');
    const statusText = document.getElementById('syncStatus');
    
    if (isError) {
        indicator.style.background = '#e53e3e';
        indicator.style.animation = 'none';
    } else if (status === 'syncing') {
        indicator.style.background = '#ed8936';
        indicator.style.animation = 'pulse 0.5s infinite';
    } else {
        indicator.style.background = '#48bb78';
        indicator.style.animation = 'pulse 2s infinite';
    }
    
    statusText.textContent = status;
}

async function loadFromSupabase() {
    try {
        setSyncStatus('Loading from cloud...', false);
        
        const { data, error } = await supabase
            .from('roadmap_progress')
            .select('*')
            .eq('user_id', USER_ID);
        
        if (error) throw error;
        
        // Apply loaded data to checkboxes and notes
        data.forEach(item => {
            const checkbox = document.querySelector(`tr[data-task-index="${item.task_index}"] .checkbox`);
            if (checkbox && item.completed) {
                checkbox.checked = true;
                checkbox.closest('tr').classList.add('completed');
            }
            
            // Load notes if they exist
            if (item.notes) {
                const notesDisplay = document.getElementById(`notes-${item.task_index}`);
                if (notesDisplay) {
                    notesDisplay.textContent = item.notes;
                    notesDisplay.style.display = 'block';
                }
            }
        });
        
        calculateStats();
        setSyncStatus('Synced with Supabase ✓');
        
    } catch (error) {
        console.error('Error loading from Supabase:', error);
        setSyncStatus('Sync error - using local data', true);
        loadFromLocalStorage();
    }
}

function loadFromLocalStorage() {
    const saved = localStorage.getItem('aiRoadmapProgress');
    if (saved) {
        const progress = JSON.parse(saved);
        const checkboxes = document.querySelectorAll('.checkbox');
        checkboxes.forEach((cb, index) => {
            if (progress[index]) {
                cb.checked = true;
                cb.closest('tr').classList.add('completed');
            }
        });
    }
    
    // Load notes from localStorage
    const savedNotes = localStorage.getItem('aiRoadmapNotes');
    if (savedNotes) {
        const notes = JSON.parse(savedNotes);
        Object.keys(notes).forEach(taskIndex => {
            const notesDisplay = document.getElementById(`notes-${taskIndex}`);
            if (notesDisplay && notes[taskIndex]) {
                notesDisplay.textContent = notes[taskIndex];
                notesDisplay.style.display = 'block';
            }
        });
    }
    
    calculateStats();
}

async function updateProgress(checkbox, taskIndex) {
    const row = checkbox.closest('tr');
    const isCompleted = checkbox.checked;
    
    if (isCompleted) {
        row.classList.add('completed');
    } else {
        row.classList.remove('completed');
    }
    
    // Update localStorage immediately
    saveToLocalStorage();
    calculateStats();
    
    // Sync to Supabase
    await syncToSupabase(taskIndex, isCompleted);
}

async function syncToSupabase(taskIndex, completed) {
    if (isSyncing) return;
    
    try {
        isSyncing = true;
        setSyncStatus('Syncing...', false);
        
        const { data, error } = await supabase
            .from('roadmap_progress')
            .upsert({
                user_id: USER_ID,
                task_index: taskIndex,
                completed: completed,
                completed_at: completed ? new Date().toISOString() : null,
                updated_at: new Date().toISOString()
            }, {
                onConflict: 'user_id,task_index'
            });
        
        if (error) throw error;
        
        setSyncStatus('Synced ✓');
        
    } catch (error) {
        console.error('Supabase sync error:', error);
        setSyncStatus('Sync failed - saved locally', true);
    } finally {
        isSyncing = false;
    }
}

async function syncNotesToSupabase(taskIndex, notes) {
    try {
        setSyncStatus('Syncing notes...', false);
        
        const { data: existing } = await supabase
            .from('roadmap_progress')
            .select('*')
            .eq('user_id', USER_ID)
            .eq('task_index', taskIndex)
            .single();
        
        const { error } = await supabase
            .from('roadmap_progress')
            .upsert({
                user_id: USER_ID,
                task_index: taskIndex,
                completed: existing?.completed || false,
                notes: notes,
                updated_at: new Date().toISOString()
            }, {
                onConflict: 'user_id,task_index'
            });
        
        if (error) throw error;
        
        setSyncStatus('Notes synced ✓');
        
    } catch (error) {
        console.error('Notes sync error:', error);
        setSyncStatus('Note sync failed - saved locally', true);
    }
}

function saveToLocalStorage() {
    const checkboxes = document.querySelectorAll('.checkbox');
    const progress = [];
    checkboxes.forEach(cb => {
        progress.push(cb.checked);
    });
    localStorage.setItem('aiRoadmapProgress', JSON.stringify(progress));
}

function calculateStats() {
    const allCheckboxes = document.querySelectorAll('.checkbox');
    const completedCheckboxes = document.querySelectorAll('.checkbox:checked');
    const total = allCheckboxes.length;
    const completed = completedCheckboxes.length;
    const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
    
    let budgetSpent = 0;
    completedCheckboxes.forEach(cb => {
        budgetSpent += parseInt(cb.dataset.cost) || 0;
    });
    
    document.getElementById('completedTasks').textContent = completed;
    document.getElementById('totalTasks').textContent = total;
    document.getElementById('progressBar').style.width = percentage + '%';
    document.getElementById('progressBar').textContent = percentage + '%';
    document.getElementById('spentBudget').textContent = '₹' + budgetSpent.toLocaleString('en-IN');
    
    const phase1Tasks = 8;
    const phase2Tasks = 7;
    const phase3Tasks = 7;
    
    let currentPhase = 'Phase 1';
    if (completed > phase1Tasks + phase2Tasks + phase3Tasks) {
        currentPhase = 'Phase 4';
    } else if (completed > phase1Tasks + phase2Tasks) {
        currentPhase = 'Phase 3';
    } else if (completed > phase1Tasks) {
        currentPhase = 'Phase 2';
    }
    
    document.getElementById('currentPhase').textContent = currentPhase;
}

function openNotesModal(taskIndex, week, task) {
    currentEditingTask = taskIndex;
    document.getElementById('modalWeek').textContent = week;
    document.getElementById('modalTask').textContent = task;
    
    // Load existing notes
    const notesDisplay = document.getElementById(`notes-${taskIndex}`);
    const existingNotes = notesDisplay ? notesDisplay.textContent : '';
    document.getElementById('notesTextarea').value = existingNotes;
    
    document.getElementById('notesModal').classList.add('active');
}

function closeNotesModal() {
    document.getElementById('notesModal').classList.remove('active');
    currentEditingTask = null;
}

async function saveNotes() {
    if (currentEditingTask === null) return;
    
    const notes = document.getElementById('notesTextarea').value.trim();
    const notesDisplay = document.getElementById(`notes-${currentEditingTask}`);
    
    if (notesDisplay) {
        notesDisplay.textContent = notes;
        notesDisplay.style.display = notes ? 'block' : 'none';
    }
    
    // Save to localStorage
    const savedNotes = JSON.parse(localStorage.getItem('aiRoadmapNotes') || '{}');
    savedNotes[currentEditingTask] = notes;
    localStorage.setItem('aiRoadmapNotes', JSON.stringify(savedNotes));
    
    // Sync to Supabase
    await syncNotesToSupabase(currentEditingTask, notes);
    
    closeNotesModal();
}

async function manualSync() {
    setSyncStatus('Manual sync...', false);
    await loadFromSupabase();
}

async function resetProgress() {
    if (!confirm('Are you sure you want to reset ALL progress? This will delete everything from the cloud and cannot be undone!')) {
        return;
    }
    
    try {
        setSyncStatus('Resetting...', false);
        
        // Delete from Supabase
        const { error } = await supabase
            .from('roadmap_progress')
            .delete()
            .eq('user_id', USER_ID);
        
        if (error) throw error;
        
        // Clear localStorage
        localStorage.removeItem('aiRoadmapProgress');
        localStorage.removeItem('aiRoadmapNotes');
        
        // Clear UI
        document.querySelectorAll('.checkbox').forEach(cb => {
            cb.checked = false;
            cb.closest('tr').classList.remove('completed');
        });
        
        document.querySelectorAll('.notes-display').forEach(nd => {
            nd.textContent = '';
            nd.style.display = 'none';
        });
        
        calculateStats();
        setSyncStatus('Reset complete ✓');
        
    } catch (error) {
        console.error('Reset error:', error);
        alert('Error resetting progress. Please try again.');
        setSyncStatus('Reset failed', true);
    }
}

function exportToCSV() {
    let csv = 'Phase,Week,Task,Action Items,Hours,Cost,Completed,Notes\n';
    
    document.querySelectorAll('.phase').forEach((phase, phaseIndex) => {
        if (phaseIndex >= 4) return;
        
        const phaseTitle = phase.querySelector('.phase-title')?.textContent || '';
        const rows = phase.querySelectorAll('tbody tr');
        
        rows.forEach(row => {
            const taskIndex = row.dataset.taskIndex;
            const checkbox = row.querySelector('.checkbox');
            const cells = row.querySelectorAll('td');
            const week = cells[1]?.textContent.trim() || '';
            const task = cells[2]?.textContent.trim().replace(/,/g, ';') || '';
            const actions = cells[3]?.textContent.trim().replace(/,/g, ';').replace(/\n/g, ' | ') || '';
            const hours = cells[4]?.textContent.trim() || '';
            const cost = cells[5]?.textContent.trim() || '';
            const completed = checkbox?.checked ? 'Yes' : 'No';
            const notes = document.getElementById(`notes-${taskIndex}`)?.textContent.trim().replace(/,/g, ';') || '';
            
            csv += `"${phaseTitle}","${week}","${task}","${actions}","${hours}","${cost}","${completed}","${notes}"\n`;
        });
    });
    
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'AI_Leadership_Roadmap_Prakhar_Bansal.csv';
    a.click();
}

// Close modal when clicking outside
document.getElementById('notesModal').addEventListener('click', function(e) {
    if (e.target === this) {
        closeNotesModal();
    }
});

// Initialize on load
calculateStats();