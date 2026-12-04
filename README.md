# Mini BI — Brauzer Daxilində İşləyən İnteraktiv Analitika və Dashboard Qurucusu

**Mini BI** — heç bir backend (server) tələb etmədən, bütün məlumatları **tamamilə istifadəçinin brauzerində** emal edən Power BI üslublu yüngül biznes analitikası (BI) veb tətbiqidir. CSV və Excel (`.xlsx`) fayllarınızı yükləyin, məlumatları təmizləyin, interaktiv qrafiklər qurun, çarpaz filtrləmə (cross-filtering) edin və satışlara əsaslanan avtomatik məsləhətlər alın.

---

## Video və Animasiyalı İcmal

Aşağıdakı animasiyada və video icmalda Mini BI-ın əsas iş axını — dashboard görünüşü, məlumatların təmizlənməsi, qaranlıq temada çarpaz filtrləmə və satış tövsiyələri bölməsi göstərilir:

![Mini BI İnteraktiv Demo Animasiyası](docs/media/mini-bi-demo.gif)

- **Tam video icmal (MP4):** [docs/media/mini-bi-walkthrough.mp4](docs/media/mini-bi-walkthrough.mp4)

<video src="docs/media/mini-bi-walkthrough.mp4" controls width="100%"></video>

---

## Əsas Funksiyalar və Şəkillərlə İzah

### 1. İnteraktiv Hesabat və Vizual Qrafiklər (`Report` bölməsi)

![Mini BI Dashboard Ümumi Görünüşü](docs/media/01-dashboard-overview.jpg)

- **7 fərqli vizual növü:**
  - **KPI kartı** (`Sum`, `Average`, `Count`, `Min`, `Max`)
  - **Sütun qrafiki** (`Column chart`)
  - **Üfüqi çubuq qrafiki** (`Bar chart`)
  - **Xətti qrafik** (`Line chart` + sağ paneldən açılıb-bağlanan **hamarlaşdırılmış trend xətti / Bezier əyrisi**)
  - **Dairəvi və Donut qrafik** (`Pie / Donut chart`)
  - **Xülasə cədvəli** (`Table` — cəmlər və faiz payı ilə)
  - **Slicer (Filtr siyahısı)** — axtarış dəstəkli çoxlu seçim filtri
- **Tarix iyerarxiyası:** Tarix tipli sütunlar üçün avtomatik olaraq **İl (`Year`)**, **Rüb (`Quarter`)**, **Ay (`Month`)** və **Tam tarix (`Full date`)** qruplaşdırması.
- **Sürüşdür və ölçüləndir (Drag & Resize):** Hər bir vizualı başlıqdan tutaraq yerini dəyişdirə (reorder), sağ-aşağı küncdən tutaraq 12 sütunlu grid üzərində ölçüsünü böyüdüb-kiçildə, başlığını birbaşa üzərinə klikləyib dəyişdirə bilərsiniz.
- **Sağ tənzimləmə paneli:** Vizualın növünü, kateqoriya/dəyər sahələrini, hesablama metodunu, sıralamanı, rəng palitrasını və grid ölçüsünü dərhal redaktə edin.

---

### 2. Məlumatların Yüklənməsi, Tip Təyini və Təmizlənməsi (`Data` bölməsi)

![Məlumatların Önizləməsi və Təmizlənməsi](docs/media/02-data-cleaning.jpg)

- **CSV və Excel (`.xlsx`) dəstəyi:** İstənilən cədvəl faylını yükləyin və ya bir kliklə **"Load sample data"** düyməsi ilə hazır qlobal satış məlumatlarını açın.
- **Avtomatik tip aşkarlanması:** Sütunlar avtomatik olaraq **Rəqəm (`Number`)**, **Tarix (`Date`)** və ya **Mətn (`Text`)** kimi tanınır və sol **Fields** panelində uyğun ikona ilə göstərilir.
- **İlk 100 sətirlik önizləmə:** `Data` tabında cədvəli rəqəmlərlə hizalanmış şəkildə rahat yoxlayın.
- **Clean data (Məlumat təmizləmə) alətləri:**
  - Sütun adlarını dəyişdirin
  - Sütunların məlumat tipini (`Text`, `Number`, `Date`) yenidən təyin edin
  - Lazımsız sütunları silin
  - Dəyərləri toplu əvəz edin (məsələn: `"U.S."` → `"United States"`)

---

### 3. Çarpaz Filtrləmə (Cross-Filtering) və İşıqlı / Qaranlıq Tema

![Qaranlıq Temada Çarpaz Filtrləmə](docs/media/03-cross-filtering.jpg)

- **Bir kliklə bütün səhifəni filtrləyin:** İstənilən çubuq, sütun, dairə dilimi, xətt nöqtəsi, cədvəl sətri və ya slicer elementinə kliklədikdə səhifədəki bütün digər vizuallar dərhal həmin seçimə görə yenilənir. Yenidən kliklədikdə filtr ləğv olunur.
- **Seçim vurğulanması:** Seçilmiş elementlər parlaq qalır, digər elementlər isə solğunlaşdırılır (`dimmed`). Kursoru üzərinə gətirdikdə dəqiq rəqəmləri göstərən tooltip açılır.
- **Aktiv filtr çipləri:** Yuxarı paneldə aktiv filtrlər ayrıca düymələr şəklində görünür və istənilən filtri tək-tək və ya **"Clear all"** ilə hamısını birdən silmək olur.
- **İşıqlı və Qaranlıq tema:** Yuxarı sağdakı tema düyməsi ilə rahat keçid edin.

---

### 4. Satışlara Görə Avtomatik Məsləhətlər (`Insights` bölməsi)

![Satışlara Görə Məsləhətlər Paneli](docs/media/04-sales-insights.jpg)

- **Brauzer içi analitika mühərriki:** Yüklənmiş və ya aktiv filtrlərdən keçirilmiş satış məlumatlarını yerli olaraq təhlil edir (xarici server və ya API istifadə olunmur).
- **Konkret tövsiyələr:**
  - **Əsas lider və zəif seqmentlər:** Hansı kateqoriya və ya regionun gəlirdə lider olduğunu, hansının geridə qaldığını göstərir.
  - **Asılılıq riski:** Satışların ≥45%-i tək seqmentdən gələrsə şaxələndirmə xəbərdarlığı verir.
  - **Mənfəət marjası fərqi:** Satış və mənfəət sütunları mövcuddursa, ən yüksək və ən aşağı marjalı qrupları müqayisə edir.
  - **Dövr üzrə dinamika:** Tarix sütununa əsasən son dövrlərdəki artım və ya eniş faizini hesablayıb addım təklif edir.
  - **Orta çek potensialı:** Yüksək həcmli sifarişlərlə orta sifariş məbləği arasındakı fərqə görə upsell/paket təklifləri verir.
- **Bir kliklə qrafik əlavə et:** İstənilən məsləhət kartının yanındakı düymə ilə tövsiyə olunan qrafiki birbaşa hesabata əlavə edə bilərsiniz.
- **Dil seçimi:** `Azərbaycanca` və `English` arasında ani keçid.

---

### 5. Çoxsəhifəli Hesabatlar, Saxlama və İxrac

- **Səhifə tabları:** Aşağı paneldən **"Add page"** düyməsi ilə yeni səhifələr əlavə edin, səhifə adına iki dəfə klikləyib adını dəyişin və ya silin.
- **Avtomatik yaddaş (`localStorage`):** Bütün məlumatlar, səhifələr, vizuallar və aktiv filtrlər avtomatik olaraq brauzerdə yadda saxlanılır.
- **JSON İxrac / İdxal:** Bütün hesabatı `.json` faylı kimi yükləyin və istənilən vaxt yenidən açın.
- **PNG və PDF İxrac:** Aktiv hesabat səhifəsini yüksək keyfiyyətli **PNG** şəkli və ya **PDF** sənədi kimi yükləyin.

---

## Addım-Addım İstifadə Qaydası

1. **Məlumat yükləyin:** Yuxarı paneldə **Upload file** düyməsini sıxıb `.csv` və ya `.xlsx` faylı seçin (yaxud test etmək üçün **Load sample data** klikləyin).
2. **Məlumatı yoxlayın və təmizləyin:** **Data** tabına keçib sütun tiplərini yoxlayın, lazım gəldikdə adları dəyişdirin və ya səhv dəyərləri əvəz edin.
3. **Vizuallar qurun:** **Report** tabında **+ Add visual** düyməsini sıxın (və ya sol **Fields** panelində bir sahənin üzərinə klikləyin), vizual növünü, kateqoriyanı, dəyər sahəsini və hesablamanı seçin.
4. **İnteraktiv analiz edin:** Qrafiklərdəki elementlərə klikləyərək çarpaz filtrləmə tətbiq edin.
5. **Məsləhətlərə baxın:** **Insights** tabına keçərək satışlarınıza uyğun avtomatik tövsiyələri oxuyun və lazım olan qrafikləri hesabata əlavə edin.
6. **Yadda saxlayın və paylaşın:** **Export** menyusundan səhifəni **PNG/PDF** kimi və ya bütün hesabatı **JSON** faylı kimi endirin.

---

## Quraşdırma və Yerli Mühitdə İşə Salma

Layihəni kompüterinizdə işə salmaq üçün Node.js (v18+) quraşdırılmış olmalıdır:

```bash
# 1. Asılılıqları quraşdırın
npm install

# 2. İnkişaf serverini (port 3000) işə salın
npm run dev

# 3. İstehsal (production) build hazırlayın
npm run build
```

---

## Texnologiya Stack-i və Layihə Strukturu

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4
- **Qrafiklər:** Recharts
- **Fayl oxuma (CSV / Excel):** PapaParse, SheetJS (`xlsx`)
- **İxrac (PNG / PDF):** `html-to-image`, `jsPDF`
- **İkonlar:** Lucide React

```text
├── docs/
│   └── media/                  # README üçün ekran görüntüləri, GIF və MP4 video
├── src/
│   ├── components/
│   │   ├── AddVisualModal.tsx  # Yeni vizual əlavə etmə pəncərəsi
│   │   ├── DataTab.tsx         # 100 sətirlik önizləmə və məlumat təmizləmə alətləri
│   │   ├── FieldIcon.tsx       # Rəqəm, tarix və mətn sahə ikonları
│   │   ├── FieldsPanel.tsx     # Sol paneldə sahələrin siyahısı
│   │   ├── FilterBar.tsx       # Aktiv çarpaz filtr çipləri və "Clear all"
│   │   ├── InsightsTab.tsx     # Satışlara görə məsləhətlər və təhlil paneli
│   │   ├── PageTabs.tsx        # Çoxsəhifəli hesabat tabları
│   │   ├── SettingsPanel.tsx   # Sağ vizual tənzimləmə paneli
│   │   ├── TopToolbar.tsx      # Üst idarəetmə paneli
│   │   └── VisualCard.tsx      # Bütün Recharts vizualları, drag & resize
│   ├── types/
│   │   └── bi.ts               # Əsas TypeScript tipləri
│   ├── utils/
│   │   ├── aggregator.ts       # Qruplaşdırma, tarix iyerarxiyası və filtrləmə
│   │   ├── dataParser.ts       # CSV / XLSX oxuma və avtomatik tip təyini
│   │   ├── exporters.ts        # PNG, PDF və JSON ixrac/idxal funksiyaları
│   │   ├── palettes.ts         # Qrafik rəng palitraları
│   │   ├── salesInsights.ts    # Brauzer içi satış məsləhəti mühərriki
│   │   └── sampleData.ts       # Hazır nümunə satış məlumatları
│   ├── App.tsx                 # Əsas tətbiq və localStorage idarəetməsi
│   └── index.css               # Tailwind v4 konfiqurasiyası və tema stilləri
├── index.html
├── package.json
└── README.md
```
