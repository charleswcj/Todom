/**
 * 待办数据的本地持久化模块。
 * 只负责把数据安全地读写到 localStorage：存储键集中定义在这里，
 * 读取时对旧数据做校验与修复，写入失败（隐私模式 / 配额已满）时返回 false。
 */
(function (global) {
  'use strict';

  // 带版本号的键名：数据结构变更时可以升级到 v2 而不污染旧数据
  const STORAGE_KEY = 'native-todolist/v1';

  /**
   * 把一条未知形态的原始数据规整为合法的待办对象。
   * @param {unknown} raw localStorage 中解析出的单项
   * @param {number} index 该项在数组中的下标，用于兜底生成 id
   * @returns {{id: string, title: string, completed: boolean, createdAt: number} | null} 非法数据返回 null
   */
  function normalize(raw, index) {
    if (!raw || typeof raw !== 'object') return null;

    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    if (!title) return null;

    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id : `restored-${index}`,
      title,
      completed: Boolean(raw.completed),
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    };
  }

  /**
   * 从 localStorage 读取待办列表。任何异常都降级为空数组，保证页面能正常启动。
   * @returns {Array<{id: string, title: string, completed: boolean, createdAt: number}>}
   */
  function load() {
    let text;
    try {
      text = global.localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      // 某些浏览器在禁用存储时会直接抛异常
      console.warn('读取本地存储失败，已使用空列表：', error);
      return [];
    }

    if (!text) return [];

    try {
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) return [];
      return parsed.map(normalize).filter(Boolean);
    } catch (error) {
      console.warn('本地存储数据已损坏，已忽略：', error);
      return [];
    }
  }

  /**
   * 把待办列表写入 localStorage。
   * @param {Array<{id: string, title: string, completed: boolean, createdAt: number}>} todos 待保存的列表
   * @returns {boolean} 写入成功返回 true
   */
  function save(todos) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
      return true;
    } catch (error) {
      // 常见的失败原因：隐私模式禁用存储、超出配额
      console.warn('写入本地存储失败：', error);
      return false;
    }
  }

  global.TodoStorage = {
    STORAGE_KEY,
    load,
    save,
  };
})(window);