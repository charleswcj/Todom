/**
 * 待办清单的页面逻辑：状态管理 + DOM 渲染 + 事件处理。
 * 采用「单一状态源 + 重新渲染」的思路：所有修改都先改 state，
 * 再执行 persist() 落盘、render() 更新界面，便于理解数据驱动视图。
 */
(function () {
  'use strict';

  const MAX_TITLE_LENGTH = 100;
  const storage = window.TodoStorage;

  // ---------- DOM 引用 ----------
  const form = document.getElementById('todo-form');
  const input = document.getElementById('todo-input');
  const inputError = document.getElementById('input-error');
  const list = document.getElementById('todo-list');
  const emptyState = document.getElementById('empty-state');
  const countLabel = document.getElementById('todo-count');
  const clearCompletedBtn = document.getElementById('clear-completed');
  const filters = document.querySelector('.filters');
  const liveRegion = document.getElementById('live-region');

  // ---------- 应用状态 ----------
  const state = {
    todos: storage.load(),
    filter: 'all', // all | active | completed
    editingId: null,
  };

  /**
   * 生成待办 id，优先使用浏览器内置的随机 UUID。
   * @returns {string}
   */
  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  /**
   * 根据当前筛选条件返回可见的待办列表。
   * @returns {Array<{id: string, title: string, completed: boolean, createdAt: number}>}
   */
  function getVisibleTodos() {
    if (state.filter === 'active') {
      return state.todos.filter((todo) => !todo.completed);
    }
    if (state.filter === 'completed') {
      return state.todos.filter((todo) => todo.completed);
    }
    return state.todos;
  }

  /**
   * 把 state 写入 localStorage，失败时通过实时播报区域提示用户。
   */
  function persist() {
    if (!storage.save(state.todos)) {
      announce('保存失败：浏览器本地存储不可用或空间已满');
    }
  }

  /**
   * 向屏幕阅读器播报一条消息。先清空再延迟写入，保证相同文案也能触发播报。
   * @param {string} message 要播报的文案
   */
  function announce(message) {
    liveRegion.textContent = '';
    window.setTimeout(() => {
      liveRegion.textContent = message;
    }, 50);
  }

  /**
   * 在输入框下方显示校验错误，并标记输入框为无效状态。
   * @param {HTMLInputElement} target 出错的输入框
   * @param {string} message 错误文案
   */
  function showError(target, message) {
    inputError.textContent = message;
    inputError.hidden = false;
    target.setAttribute('aria-invalid', 'true');
  }

  /**
   * 清除表单校验错误状态。
   * @param {HTMLInputElement} [target] 需要恢复的输入框，默认是新增输入框
   */
  function clearError(target) {
    inputError.textContent = '';
    inputError.hidden = true;
    input.setAttribute('aria-invalid', 'false');
    if (target && target !== input) {
      target.removeAttribute('aria-invalid');
    }
  }

  /**
   * 校验待办标题，非法时显示错误提示并返回 null。
   * @param {string} rawTitle 原始输入文本
   * @param {HTMLInputElement} target 对应的输入框
   * @returns {string | null} 去除首尾空格后的标题
   */
  function validateTitle(rawTitle, target) {
    const title = rawTitle.trim();
    if (!title) {
      showError(target, '请输入待办内容');
      return null;
    }
    if (title.length > MAX_TITLE_LENGTH) {
      showError(target, `内容不能超过 ${MAX_TITLE_LENGTH} 个字符`);
      return null;
    }
    return title;
  }

  // ---------- DOM 构建 ----------
  /**
   * 创建一个普通展示态的待办列表项。
   * @param {{id: string, title: string, completed: boolean}} todo 待办数据
   * @returns {HTMLLIElement}
   */
  function createDisplayItem(todo) {
    const li = document.createElement('li');
    li.className = 'todo-item';
    li.dataset.id = todo.id;
    if (todo.completed) li.classList.add('is-completed');

    const label = document.createElement('label');
    label.className = 'todo-item__main';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'todo-item__checkbox';
    checkbox.checked = todo.completed;
    checkbox.setAttribute(
      'aria-label',
      `${todo.completed ? '标记为未完成' : '标记为已完成'}：${todo.title}`
    );

    const text = document.createElement('span');
    text.className = 'todo-item__text';
    // 使用 textContent 而不是 innerHTML，天然防止 XSS
    text.textContent = todo.title;

    label.append(checkbox, text);

    const actions = document.createElement('div');
    actions.className = 'todo-item__actions';

    const editBtn = createActionButton('edit', '编辑', '编辑', todo.title);
    const deleteBtn = createActionButton('delete', '删除', '删除', todo.title, 'is-danger');
    actions.append(editBtn, deleteBtn);

    li.append(label, actions);
    return li;
  }

  /**
   * 创建编辑态的待办列表项：文本替换为输入框，操作按钮换成保存与取消。
   * @param {{id: string, title: string}} todo 待办数据
   * @returns {HTMLLIElement}
   */
  function createEditingItem(todo) {
    const li = document.createElement('li');
    li.className = 'todo-item is-editing';
    li.dataset.id = todo.id;

    const editInput = document.createElement('input');
    editInput.type = 'text';
    editInput.className = 'todo-item__edit-input';
    editInput.value = todo.title;
    editInput.maxLength = MAX_TITLE_LENGTH;
    editInput.setAttribute('aria-label', `编辑待办：${todo.title}`);

    const actions = document.createElement('div');
    actions.className = 'todo-item__actions';
    actions.append(
      createActionButton('save', '保存', '保存修改', todo.title),
      createActionButton('cancel', '取消', '取消编辑', todo.title)
    );

    li.append(editInput, actions);
    return li;
  }

  /**
   * 创建一个带无障碍标签的操作按钮。
   * @param {string} action data-action 的值，用于事件委托识别
   * @param {string} label 按钮可见文字
   * @param {string} ariaVerb 读屏器播报的动作说明
   * @param {string} todoTitle 关联的待办标题
   * @param {string} [extraClass] 额外类名
   * @returns {HTMLButtonElement}
   */
  function createActionButton(action, label, ariaVerb, todoTitle, extraClass) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `todo-item__action${extraClass ? ` ${extraClass}` : ''}`;
    button.dataset.action = action;
    button.textContent = label;
    button.setAttribute('aria-label', `${ariaVerb}：${todoTitle}`);
    return button;
  }

  // ---------- 渲染 ----------
  /**
   * 根据 state 刷新整个界面：计数、筛选按钮、列表、空状态与清除按钮。
   */
  function render() {
    const visibleTodos = getVisibleTodos();
    const remaining = state.todos.filter((todo) => !todo.completed).length;
    const hasCompleted = state.todos.some((todo) => todo.completed);

    countLabel.textContent = `剩余 ${remaining} 项`;

    // 同步筛选按钮的 aria-pressed 状态
    filters.querySelectorAll('[data-filter]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.filter === state.filter));
    });

    // 用 DocumentFragment 批量插入，减少重排次数
    const fragment = document.createDocumentFragment();
    visibleTodos.forEach((todo) => {
      fragment.append(state.editingId === todo.id ? createEditingItem(todo) : createDisplayItem(todo));
    });
    list.replaceChildren(fragment);

    const isEmpty = visibleTodos.length === 0;
    list.hidden = isEmpty;
    emptyState.hidden = !isEmpty;
    if (isEmpty) {
      if (state.filter === 'active') emptyState.textContent = '没有进行中的事项。';
      else if (state.filter === 'completed') emptyState.textContent = '还没有已完成的事项。';
      else emptyState.textContent = '还没有待办事项，先添加一条吧。';
    }

    clearCompletedBtn.disabled = !hasCompleted;
  }

  // ---------- 业务操作 ----------
  /**
   * 新增一条待办。
   * @param {string} rawTitle 输入框中的文本
   */
  function addTodo(rawTitle) {
    const title = validateTitle(rawTitle, input);
    if (!title) {
      input.focus();
      return;
    }

    state.todos.push({
      id: generateId(),
      title,
      completed: false,
      createdAt: Date.now(),
    });
    clearError();
    input.value = '';
    persist();
    render();
    announce(`已添加「${title}」`);
    input.focus();
  }

  /**
   * 切换某条待办的完成状态。
   * @param {string} id 待办 id
   */
  function toggleTodo(id) {
    const todo = state.todos.find((item) => item.id === id);
    if (!todo) return;

    todo.completed = !todo.completed;
    persist();
    render();
    announce(`${todo.completed ? '已完成' : '未完成'}：「${todo.title}」`);
  }

  /**
   * 删除某条待办。
   * @param {string} id 待办 id
   */
  function deleteTodo(id) {
    const index = state.todos.findIndex((item) => item.id === id);
    if (index === -1) return;

    const [removed] = state.todos.splice(index, 1);
    if (state.editingId === id) state.editingId = null;
    persist();
    render();
    announce(`已删除「${removed.title}」`);
  }

  /**
   * 进入编辑态，并让编辑输入框获得焦点、光标定位到末尾。
   * @param {string} id 待办 id
   */
  function startEdit(id) {
    state.editingId = id;
    clearError();
    render();

    const editInput = list.querySelector('.todo-item__edit-input');
    if (editInput) {
      editInput.focus();
      editInput.setSelectionRange(editInput.value.length, editInput.value.length);
    }
  }

  /**
   * 退出编辑态并恢复展示。
   * @param {string} id 待办 id
   */
  function cancelEdit(id) {
    state.editingId = null;
    clearError();
    render();

    const editBtn = list.querySelector(`.todo-item[data-id="${CSS.escape(id)}"] [data-action="edit"]`);
    if (editBtn) editBtn.focus();
  }

  /**
   * 提交编辑结果。内容为空时停留在编辑态并提示错误。
   * @param {string} id 待办 id
   */
  function commitEdit(id) {
    const editInput = list.querySelector('.todo-item__edit-input');
    if (!editInput) return;

    const title = validateTitle(editInput.value, editInput);
    if (!title) {
      editInput.focus();
      return;
    }

    const todo = state.todos.find((item) => item.id === id);
    if (todo) todo.title = title;
    state.editingId = null;
    clearError();
    persist();
    render();
    announce(`已更新为「${title}」`);

    const editBtn = list.querySelector(`.todo-item[data-id="${CSS.escape(id)}"] [data-action="edit"]`);
    if (editBtn) editBtn.focus();
  }

  /**
   * 更新筛选条件；切换筛选时退出可能存在的编辑态。
   * @param {string} filter all | active | completed
   */
  function setFilter(filter) {
    state.filter = filter;
    state.editingId = null;
    clearError();
    render();
  }

  /**
   * 删除全部已完成事项。
   */
  function clearCompleted() {
    const completedCount = state.todos.filter((todo) => todo.completed).length;
    if (completedCount === 0) return;

    state.todos = state.todos.filter((todo) => !todo.completed);
    state.editingId = null;
    persist();
    render();
    announce(`已清除 ${completedCount} 项已完成事项`);
  }

  /**
   * 从事件目标向上查找所在的列表项，取出待办 id。
   * @param {Element} target 事件触发元素
   * @returns {string | null}
   */
  function findTodoId(target) {
    const li = target.closest('.todo-item');
    return li ? li.dataset.id : null;
  }

  // ---------- 事件绑定 ----------
  form.addEventListener('submit', (event) => {
    // 阻止表单默认提交导致的页面刷新
    event.preventDefault();
    addTodo(input.value);
  });

  // 输入时实时清除上一次的校验错误
  input.addEventListener('input', () => {
    if (!inputError.hidden) clearError();
  });

  // 事件委托：列表项会反复重建，把监听器挂在父元素上只需绑定一次
  list.addEventListener('change', (event) => {
    const checkbox = event.target.closest('.todo-item__checkbox');
    if (!checkbox) return;
    const id = findTodoId(checkbox);
    if (id) toggleTodo(id);
  });

  list.addEventListener('click', (event) => {
    const actionBtn = event.target.closest('[data-action]');
    if (!actionBtn) return;

    const id = findTodoId(actionBtn);
    if (!id) return;

    switch (actionBtn.dataset.action) {
      case 'edit':
        startEdit(id);
        break;
      case 'delete':
        deleteTodo(id);
        break;
      case 'save':
        commitEdit(id);
        break;
      case 'cancel':
        cancelEdit(id);
        break;
    }
  });

  list.addEventListener('keydown', (event) => {
    const editInput = event.target.closest('.todo-item__edit-input');
    if (!editInput) return;

    const id = findTodoId(editInput);
    if (!id) return;

    if (event.key === 'Enter') {
      event.preventDefault();
      commitEdit(id);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelEdit(id);
    }
  });

  // 编辑输入时清除该输入框的错误标记
  list.addEventListener('input', (event) => {
    const editInput = event.target.closest('.todo-item__edit-input');
    if (editInput && !inputError.hidden) clearError(editInput);
  });

  filters.addEventListener('click', (event) => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    setFilter(button.dataset.filter);
  });

  clearCompletedBtn.addEventListener('click', clearCompleted);

  // 首次渲染
  clearError();
  render();
})();