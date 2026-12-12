const STORAGE_KEY = 'forum-erp.tasks.v1';

const initialTasks = [
  { id: 'T-1', title: 'Проверить исправление инцидента на проде', priority: 1, assignee: 'E5', meetingId: 'REQ-2', due: '', done: false },
  { id: 'T-2', title: 'Согласовать границы нового модуля', priority: 2, assignee: 'E2', meetingId: 'REQ-1', due: '', done: false },
  { id: 'T-3', title: 'Подготовить правки к макетам лендинга', priority: 3, assignee: 'E6', meetingId: 'M03', due: '', done: false },
];

export function getTasks() {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') ?? initialTasks;
}

export function saveTasks(tasks) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}
