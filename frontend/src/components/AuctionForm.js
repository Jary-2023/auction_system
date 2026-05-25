import React from 'react';
import { uploadImage } from '../lib/api';

const defaultForm = {
  liveRoomId: '',
  liveRoomTitle: '',
  autoStartNextLotEnabled: false,
  autoStartNextLotDelaySeconds: 5,
  lotOrder: 1,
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

function mergeWithDefaultForm(initialValue) {
  return {
    ...defaultForm,
    ...(initialValue || {}),
  };
}

function AuctionForm({ initialValue, onSubmit, loading, submitLabel = '保存竞拍商品' }) {
  const [form, setForm] = React.useState(mergeWithDefaultForm(initialValue));
  const [uploading, setUploading] = React.useState(false);
  const [uploadMessage, setUploadMessage] = React.useState('');

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  React.useEffect(() => {
    setForm(mergeWithDefaultForm(initialValue));
  }, [initialValue]);

  async function handleFileChange(event) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setUploading(true);
    setUploadMessage('');

    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const uploaded = await uploadImage({
        fileName: file.name,
        contentType: file.type,
        base64Data: dataUrl,
      });

      updateField('imageUrl', uploaded.url);
      setUploadMessage('图片上传成功');
    } catch (error) {
      setUploadMessage(error.message || '图片上传失败');
    } finally {
      setUploading(false);
    }
  }

  return (
    <form
      className="panel form-grid"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          liveRoomId: form.liveRoomId,
          liveRoomTitle: form.liveRoomTitle,
          autoStartNextLotEnabled: Boolean(form.autoStartNextLotEnabled),
          autoStartNextLotDelaySeconds: Number(form.autoStartNextLotDelaySeconds),
          lotOrder: Number(form.lotOrder),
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
      <div className="span-2 form-intro">
        <p className="eyebrow">Auction Setup</p>
        <h3>直播间拍品配置</h3>
        <p className="muted">同一个直播间可以连续上架多个拍品。填写相同直播间编号即可把多件商品挂到同一场直播。</p>
      </div>

      <label>
        直播间编号
        <input value={form.liveRoomId} onChange={(event) => updateField('liveRoomId', event.target.value)} required />
      </label>

      <label>
        直播间标题
        <input value={form.liveRoomTitle} onChange={(event) => updateField('liveRoomTitle', event.target.value)} required />
      </label>

      <label className="toggle span-2">
        <input
          type="checkbox"
          checked={Boolean(form.autoStartNextLotEnabled)}
          onChange={(event) => updateField('autoStartNextLotEnabled', event.target.checked)}
        />
        <span>当前拍品结束后自动开始下一件</span>
      </label>

      <label>
        自动串场间隔秒数
        <input
          type="number"
          min="1"
          max="60"
          value={form.autoStartNextLotDelaySeconds}
          onChange={(event) => updateField('autoStartNextLotDelaySeconds', event.target.value)}
          required
        />
      </label>

      <label>
        拍品顺序
        <input type="number" min="1" value={form.lotOrder} onChange={(event) => updateField('lotOrder', event.target.value)} required />
      </label>

      <label>
        拍品标题
        <input value={form.title} onChange={(event) => updateField('title', event.target.value)} required />
      </label>

      <label>
        商品名称
        <input value={form.itemName} onChange={(event) => updateField('itemName', event.target.value)} required />
      </label>

      <label>
        上传图片
        <input type="file" accept="image/*" onChange={handleFileChange} disabled={uploading || loading} />
      </label>

      <label>
        图片 URL
        <input value={form.imageUrl} onChange={(event) => updateField('imageUrl', event.target.value)} />
      </label>

      <label className="span-2">
        商品描述
        <textarea value={form.description} onChange={(event) => updateField('description', event.target.value)} rows={4} />
      </label>

      {uploadMessage ? <p className="info-text span-2">{uploadMessage}</p> : null}

      <label>
        起拍价
        <input type="number" min="0" value={form.startingPrice} onChange={(event) => updateField('startingPrice', event.target.value)} required />
      </label>

      <label>
        加价幅度
        <input type="number" min="1" value={form.incrementAmount} onChange={(event) => updateField('incrementAmount', event.target.value)} required />
      </label>

      <label>
        封顶价
        <input type="number" min="1" value={form.ceilingPrice} onChange={(event) => updateField('ceilingPrice', event.target.value)} required />
      </label>

      <label>
        开始时间
        <input type="datetime-local" value={form.startTime} onChange={(event) => updateField('startTime', event.target.value)} required />
      </label>

      <label>
        结束时间
        <input type="datetime-local" value={form.endTime} onChange={(event) => updateField('endTime', event.target.value)} required />
      </label>

      <label>
        延时秒数
        <input type="number" min="10" max="30" value={form.extensionSeconds} onChange={(event) => updateField('extensionSeconds', event.target.value)} required />
      </label>

      <label>
        延时触发窗口
        <input type="number" min="5" max="30" value={form.extensionTriggerSeconds} onChange={(event) => updateField('extensionTriggerSeconds', event.target.value)} required />
      </label>

      <label>
        初始状态
        <select value={form.status} onChange={(event) => updateField('status', event.target.value)}>
          <option value="DRAFT">DRAFT</option>
          <option value="SCHEDULED">SCHEDULED</option>
        </select>
      </label>

      <button className="primary-button span-2" type="submit" disabled={loading || uploading}>
        {loading ? '提交中...' : submitLabel}
      </button>
    </form>
  );
}

export default AuctionForm;
