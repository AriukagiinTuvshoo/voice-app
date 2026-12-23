# 🎙️ VOICE — Өөрийн Монгол Хоолой Сургах Гарын Авлага (0₮ · Kaggle GPU)

Энэхүү иж бүрдлээр та **өөрийн бичлэг эсвэл зөвшөөрөлтэй/Creative Commons YouTube аудио**-оос цэвэр монгол датасет бэлдэж, **Kaggle-ийн үнэгүй GPU** дээр өөрийн монгол TTS хоолой (`.onnx`) сургаж авна.

> **Анхаарах:** Зөвхөн өөрийн дуу хоолой, Creative Commons лицензтэй эсвэл албан ёсны зөвшөөрөлтэй бичлэг ашиглаарай.

---

## 1-р алхам: Цэвэр аудио бэлдэх (30–90 минут байвал хамгийн сайн)
* Нэг хүний тод, дуу чимээгүй, арын хөгжимгүй яриа (подкаст, аудио ном, лекц, өөрийн бичлэг) байх тусам хоолой нь **яг жинхэнэ хүн шиг** гарна.
* Хэрэв YouTube линкээс татах бол эхлээд `yt-dlp` суулгана:
  ```powershell
  & "$env:LOCALAPPDATA\Programs\VOICE\runtime\python.exe" -m pip install yt-dlp
  ```

## 2-р алхам: Датасетаа автоматаар бэлдэх (1 команд)
* **Локал аудио/видео файлаас:**
  ```powershell
  & "$env:LOCALAPPDATA\Programs\VOICE\runtime\python.exe" training\prepare_mn_dataset.py "C:\path\to\my_voice.mp3" --speaker my_mn_voice
  ```
* **YouTube линкээс:**
  ```powershell
  & "$env:LOCALAPPDATA\Programs\VOICE\runtime\python.exe" training\prepare_mn_dataset.py "https://www.youtube.com/watch?v=..." --speaker my_mn_voice
  ```

Энэ скрипт нь автоматаар:
1. Аудиог цэвэр `22,050 Hz mono WAV` болгож тэнцвэржүүлнэ (`FFmpeg loudnorm`).
2. 2.5–11 секундийн цэвэр өгүүлбэрүүдээр зүсэж, чимээгүй/гажсан хэсгийг шүүнэ.
3. Өгүүлбэр бүрийг монгол текст рүү хөрвүүлж `metadata.csv` болон `metadata_f5.tsv` үүсгэнэ.
4. `training\dataset_out\my_mn_voice_dataset.zip` багцыг бэлэн болгоно.

## 3-р алхам: Kaggle дээр 0₮-өөр сургах
1. [kaggle.com](https://www.kaggle.com) руу орж **Create → New Notebook** → `training\train_kaggle_mn_tts.ipynb` файлыг импортлоно.
2. Баруун талын **Settings**:
   * **Accelerator:** `GPU T4 x2`
   * **Internet:** `ON`
3. **Input → Upload** дээр `my_mn_voice_dataset.zip` файлаа оруулаад бүх cell-ийг дарааллаар нь ажиллуулна (3–6 цаг).
4. Дуусмагц `/kaggle/working/my_mn_voice.onnx` болон `my_mn_voice.onnx.json` хоёр файлаа татаж авна!

## 4-р алхам: VOICE апп-даа холбох
Татаж авсан `my_mn_voice.onnx` + `my_mn_voice.onnx.json` хоёр файлаа `%APPDATA%\VOICE\models\tts\` хавтсанд хийгээд бид `VoiceStudio`-д шууд залгаад **100% оффлайн, хязгааргүй, өөрийн монгол хоолойгоор** уншуулдаг болгоно!
