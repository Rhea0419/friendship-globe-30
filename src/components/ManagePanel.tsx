import { useState, type FormEvent } from 'react';
import { CITY_PRESETS, type AlbumSettings, type Memory } from '../data/memories';

export type NewMemoryInput = {
  city: string;
  country: string;
  year: number;
  date: string;
  lat: number;
  lng: number;
  caption: string;
  files: File[];
};

type ManagePanelProps = {
  open: boolean;
  settings: AlbumSettings;
  musicOn: boolean;
  customMemories: Memory[];
  onClose: () => void;
  onSettings: (settings: AlbumSettings) => void;
  onToggleMusic: () => void;
  onUploadAudio: (file: File) => void;
  onAddMemory: (input: NewMemoryInput) => Promise<void>;
  onDeleteMemory: (memory: Memory) => void;
  onReplayLetter?: () => void;
};

export function ManagePanel({
  open,
  settings,
  musicOn,
  customMemories,
  onClose,
  onSettings,
  onToggleMusic,
  onUploadAudio,
  onAddMemory,
  onDeleteMemory,
  onReplayLetter,
}: ManagePanelProps) {
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [year, setYear] = useState('2026');
  const [date, setDate] = useState('2026.12.19');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [caption, setCaption] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  function applyPreset(name: string) {
    const preset = CITY_PRESETS.find((item) => item.city === name);
    if (!preset) return;
    setCity(preset.city);
    setCountry(preset.country);
    setLat(String(preset.lat));
    setLng(String(preset.lng));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const latitude = Number(lat);
    const longitude = Number(lng);
    const yearValue = Number(year);
    if (!city.trim() || !country.trim() || Number.isNaN(latitude) || Number.isNaN(longitude) || Number.isNaN(yearValue)) {
      setMessage('请填写城市、国家、年份和有效的经纬度。');
      return;
    }
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      setMessage('纬度需在 -90 到 90 之间，经度需在 -180 到 180 之间。');
      return;
    }
    setSaving(true);
    try {
      await onAddMemory({
        city: city.trim(),
        country: country.trim(),
        year: yearValue,
        date: date.trim() || `${yearValue}.01.01`,
        lat: latitude,
        lng: longitude,
        caption: caption.trim() || '又一段想和你一起珍藏的路。',
        files,
      });
      setCity('');
      setCountry('');
      setCaption('');
      setFiles([]);
      setMessage('新的足迹已经点亮在地球上。');
    } catch {
      setMessage('保存失败，请稍后再试。');
    } finally {
      setSaving(false);
    }
  }

  return (
    <aside className={`manage-panel ${open ? 'is-open' : ''}`} aria-hidden={!open}>
      <div className="panel-head">
        <div>
          <p className="eyebrow">本地珍藏</p>
          <h2>相册管理</h2>
        </div>
        <button className="icon-button" onClick={onClose} aria-label="收起相册管理">
          收起
        </button>
      </div>

      <section>
        <h3>标题与祝福</h3>
        <label>
          标题
          <input value={settings.title} onChange={(event) => onSettings({ ...settings, title: event.target.value })} />
        </label>
        <label>
          祝福
          <textarea
            rows={3}
            value={settings.tagline}
            onChange={(event) => onSettings({ ...settings, tagline: event.target.value })}
          />
        </label>
      </section>

      <section>
        <h3>开场信件</h3>
        <label>
          称呼
          <input value={settings.letterTo} onChange={(event) => onSettings({ ...settings, letterTo: event.target.value })} />
        </label>
        <label>
          信的内容
          <textarea
            rows={5}
            value={settings.letterBody}
            onChange={(event) => onSettings({ ...settings, letterBody: event.target.value })}
          />
        </label>
        <label>
          落款
          <input value={settings.letterSign} onChange={(event) => onSettings({ ...settings, letterSign: event.target.value })} />
        </label>
        {onReplayLetter && (
          <button className="panel-button" type="button" onClick={onReplayLetter}>
            重新播放开场信
          </button>
        )}
      </section>

      <section>
        <h3>背景音乐</h3>
        <button className="panel-button" onClick={onToggleMusic}>
          {musicOn ? '暂停音乐' : '播放音乐'}
        </button>
        <label className="file-label">
          上传自己的音乐
          <input
            type="file"
            accept="audio/*"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onUploadAudio(file);
            }}
          />
        </label>
      </section>

      <section>
        <h3>添加足迹</h3>
        <label>
          热门城市
          <select defaultValue="" onChange={(event) => applyPreset(event.target.value)}>
            <option value="">选择一座城市</option>
            {CITY_PRESETS.map((preset) => (
              <option key={preset.city} value={preset.city}>
                {preset.city} · {preset.country}
              </option>
            ))}
          </select>
        </label>
        <form onSubmit={submit} className="memory-form">
          <label>
            城市
            <input value={city} onChange={(event) => setCity(event.target.value)} placeholder="例如 京都" />
          </label>
          <label>
            国家
            <input value={country} onChange={(event) => setCountry(event.target.value)} placeholder="例如 日本" />
          </label>
          <div className="form-row">
            <label>
              年份
              <input value={year} onChange={(event) => setYear(event.target.value)} inputMode="numeric" />
            </label>
            <label>
              日期
              <input value={date} onChange={(event) => setDate(event.target.value)} placeholder="2026.05.20" />
            </label>
          </div>
          <div className="form-row">
            <label>
              纬度
              <input value={lat} onChange={(event) => setLat(event.target.value)} placeholder="35.0116" />
            </label>
            <label>
              经度
              <input value={lng} onChange={(event) => setLng(event.target.value)} placeholder="135.7681" />
            </label>
          </div>
          <label>
            想说的话
            <textarea rows={3} value={caption} onChange={(event) => setCaption(event.target.value)} />
          </label>
          <label className="file-label">
            上传照片或视频
            <input
              type="file"
              accept="image/*,video/*"
              multiple
              onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
            />
          </label>
          <button className="panel-button primary" type="submit" disabled={saving}>
            {saving ? '正在点亮…' : '点亮这座城市'}
          </button>
          {message && <p className="panel-message">{message}</p>}
        </form>
      </section>

      {customMemories.length > 0 && (
        <section>
          <h3>我添加的足迹</h3>
          <ul className="custom-list">
            {customMemories.map((memory) => (
              <li key={memory.id}>
                <span>
                  {memory.city}{memory.year ? ' · ' + memory.year : ''}
                </span>
                <button onClick={() => onDeleteMemory(memory)}>删除</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}
