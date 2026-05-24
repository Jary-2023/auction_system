const React = require('react');

const defaultForm = {
  title: '',
  itemName: '',
  imageUrl: '',
  description: '',
  startingPrice: 0,
  incrementAmount: 10,
  ceilingPrice: 200,
  startTime: '',
  endTime: '',
  extensionSeconds: 15,
  extensionTriggerSeconds: 20,
  status: 'DRAFT',
};

function AuctionForm({ initialValue, onSubmit, loading, submitLabel = '保存竞拍' }) {
  const [form, setForm] = React.useState(initialValue || defaultForm);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  return (
    <form
      className="panel form-grid"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          title: form.title,
          item: {
            name: form.itemName,
            imageUrl: form.imageUrl,
            description: form.description,
          },
          startingPrice: Number(form.startingPrice),
          incrementAmount: Number(form.incrementAmount),
          ceilingPrice: Number(form.ceilingPrice),
          startTime: new Date(form.startTime).toISOString(),
          endTime: new Date(form.endTime).toISOString(),
          extensionSeconds: Number(form.extensionSeconds),
          extensionTriggerSeconds: Number(form.extensionTriggerSeconds),
          status: form.status,
        });
      }}
    >
      <h3>竞拍配置</h3>
      <label>
        标题
        <input value={form.title} onChange={(e) => updateField('title', e.target.value)} required />
      </label>
      <label>
        商品名
        <input value={form.itemName} onChange={(e) => updateField('itemName', e.target.value)} required />
      </label>
      <label>
        图片 URL
        <input value={form.imageUrl} onChange={(e) => updateField('imageUrl', e.target.value)} />
      </label>
      <label className="span-2">
        商品描述
        <textarea value={form.description} onChange={(e) => updateField('description', e.target.value)} rows={4} />
      </label>
      <label>
        起拍价
        <input type="number" min="0" value={form.startingPrice} onChange={(e) => updateField('startingPrice', e.target.value)} required />
      </label>
      <label>
        加价幅度
        <input type="number" min="1" value={form.incrementAmount} onChange={(e) => updateField('incrementAmount', e.target.value)} required />
      </label>
      <label>
        封顶价
        <input type="number" min="1" value={form.ceilingPrice} onChange={(e) => updateField('ceilingPrice', e.target.value)} required />
      </label>
      <label>
        开始时间
        <input type="datetime-local" value={form.startTime} onChange={(e) => updateField('startTime', e.target.value)} required />
      </label>
      <label>
        结束时间
        <input type="datetime-local" value={form.endTime} onChange={(e) => updateField('endTime', e.target.value)} required />
      </label>
      <label>
        延时秒数
        <input type="number" min="10" max="30" value={form.extensionSeconds} onChange={(e) => updateField('extensionSeconds', e.target.value)} required />
      </label>
      <label>
        延时触发窗口
        <input type="number" min="5" max="30" value={form.extensionTriggerSeconds} onChange={(e) => updateField('extensionTriggerSeconds', e.target.value)} required />
      </label>
      <label>
        初始状态
        <select value={form.status} onChange={(e) => updateField('status', e.target.value)}>
          <option value="DRAFT">DRAFT</option>
          <option value="SCHEDULED">SCHEDULED</option>
        </select>
      </label>
      <button className="primary-button span-2" type="submit" disabled={loading}>
        {loading ? '处理中...' : submitLabel}
      </button>
    </form>
  );
}

module.exports = AuctionForm;
