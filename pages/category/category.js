// category.js - 自定义分类管理
const categoryStore = require('../../utils/category-store.js');

const ICON_OPTIONS = [
  '🍜', '🚌', '🛍️', '🏠', '🎮', '📦',
  '☕', '🎬', '💊', '📚', '✈️', '💪',
  '💰', '🎁', '📈', '🧾', '🏦', '💡'
];

Component({
  data: {
    type: 'expense',
    categories: [],
    nameInput: '',
    selectedIcon: '📦',
    iconOptions: ICON_OPTIONS,
    editingKey: '',
    editName: '',
    editIcon: '📦'
  },

  lifetimes: {
    attached() {
      this.loadCategories();
    }
  },

  methods: {
    loadCategories() {
      this.setData({
        categories: categoryStore.getCategories(this.data.type),
        nameInput: '',
        editingKey: '',
        editName: '',
        editIcon: '📦'
      });
    },

    onTypeChange(e) {
      this.setData({ type: e.currentTarget.dataset.type });
      this.loadCategories();
    },

    onNameInput(e) {
      this.setData({ nameInput: e.detail.value });
    },

    onIconTap(e) {
      this.setData({ selectedIcon: e.currentTarget.dataset.icon });
    },

    onAdd() {
      const name = String(this.data.nameInput || '').trim();
      if (name === '') {
        wx.showToast({ title: '请输入分类名称', icon: 'none' });
        return;
      }
      const created = categoryStore.addCategory(this.data.type, name, this.data.selectedIcon);
      if (!created) {
        wx.showToast({ title: '分类名称重复或无效', icon: 'none' });
        return;
      }
      this.loadCategories();
      wx.showToast({ title: '已添加', icon: 'success' });
    },

    onEditTap(e) {
      const key = e.currentTarget.dataset.key;
      const name = e.currentTarget.dataset.name || '';
      const icon = e.currentTarget.dataset.icon || '📦';
      this.setData({
        editingKey: key,
        editName: name,
        editIcon: icon
      });
    },

    onEditNameInput(e) {
      this.setData({ editName: e.detail.value });
    },

    onEditIconTap(e) {
      this.setData({ editIcon: e.currentTarget.dataset.icon });
    },

    onSaveEdit() {
      const name = String(this.data.editName || '').trim();
      if (name === '') {
        wx.showToast({ title: '请输入分类名称', icon: 'none' });
        return;
      }
      const updated = categoryStore.updateCategory(this.data.type, this.data.editingKey, {
        name: name,
        icon: this.data.editIcon
      });
      if (!updated) {
        wx.showToast({ title: '分类名称重复或无效', icon: 'none' });
        return;
      }
      this.loadCategories();
      wx.showToast({ title: '已保存', icon: 'success' });
    },

    onCancelEdit() {
      this.setData({ editingKey: '', editName: '', editIcon: '📦' });
    },

    onRemove(e) {
      const key = e.currentTarget.dataset.key;
      const name = e.currentTarget.dataset.name || '这个分类';
      wx.showModal({
        title: '删除分类',
        content: '删除「' + name + '」后，历史记录仍会保留原分类名。确定删除吗？',
        confirmText: '删除',
        confirmColor: '#E5484D',
        success: (res) => {
          if (!res.confirm) {
            return;
          }
          const ok = categoryStore.removeCategory(this.data.type, key);
          if (ok) {
            this.loadCategories();
          }
          wx.showToast({ title: ok ? '已删除' : '至少保留一个分类', icon: 'none' });
        }
      });
    },

    onReset() {
      wx.showModal({
        title: '恢复默认分类',
        content: '将清除所有自定义分类，历史记录不受影响。确定恢复吗？',
        confirmText: '恢复',
        confirmColor: '#E5484D',
        success: (res) => {
          if (!res.confirm) {
            return;
          }
          categoryStore.resetCategories();
          this.loadCategories();
          wx.showToast({ title: '已恢复默认', icon: 'none' });
        }
      });
    }
  }
});
