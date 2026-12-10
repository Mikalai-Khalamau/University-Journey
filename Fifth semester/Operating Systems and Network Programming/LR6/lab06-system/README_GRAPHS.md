# Графики и диаграммы — как открыть и пересобрать

## Быстрый способ

1. Откройте **`graphics\index.html`** двойным щелчком (работает без интернета). Там все графики, таблицы и диаграммы.
2. Пока вы не запускали эксперименты, на странице есть раздел **«ДЕМО»** — это **синтетические данные**
   (не результаты измерений), нужны только чтобы показать, как выглядят графики и проверить скрипт.
   Реальные графики появятся после `run_experiments.bat`.

## Получить реальные графики

```
build_msvc.bat  (или build_mingw.bat)
run_experiments.bat          :: эксперименты + проверка Python + графики + открытие страницы
```
или по шагам: `bin\s113_client.exe --mode all` → `make_graphs.bat`.

Нужен Python 3 (`py -3` или `python`). `make_graphs.bat` сам ставит `numpy` и `matplotlib`
(вручную: `pip install -r scripts\requirements.txt`).

| Команда | Результат |
|---|---|
| `make_graphs.bat` | графики по самому новому запуску |
| `make_graphs.bat --run-dir data\results\Student_113\Run_XXXX` | по конкретному запуску |
| `make_graphs.bat --demo` | демо на синтетических данных (`graphics\demo\`) |
| `python scripts\plot_results.py --out MyDir` | свой каталог вывода |

Вывод: `graphics\<RunId>\` (копия самого нового — `graphics\latest\`), файлы PNG и SVG:

| Файл | Содержание (оси с единицами измерения) |
|---|---|
| `fig1_time_vs_size` | **График 1**: время одного вызова, мкс, от размера массива n (лог-лог, мин–макс по запускам, ориентир O(n)) |
| `fig2_distribution` | **График 2**: распределение времени, нс на элемент, по пакетам (boxplot) |
| `fig3_ns_per_element` | время обработки одного элемента, нс |
| `fig4_scalar_calls` | время вызова Add/Sub/Mul, нс |
| `fig5_dll_load_time` | время `LoadLibraryExW` и `FreeLibrary`, мс |
| `fig6_accuracy` | отклонение `S113_Mean` от эталона |
| `results_table.md` | таблица 6.3 (конфигурации А, Б, В; запуски 1–3, среднее) + профильные показатели |

Задание требует минимум два графика: это графики 1 (время от параметра) и 2 (распределение времени выполнения).

## Исходники графиков (воспроизводимость)

* `scripts\plot_results.py` — построение графиков и таблиц; `scripts\build_gallery.py` — страница `index.html`;
  `scripts\s113_common.py` — общий код; `scripts\verify_with_python.py` — независимая проверка результатов;
  `scripts\make_reference_data.py` — эталонные массивы (`data\reference\`).
* Исходные данные: `data\results\Student_113\Run_<id>\*.csv`, `meta.json`; эталон: `data\reference\`.

## Диаграммы

Исходники в `diagrams\`, готовые картинки в `diagrams\rendered\` (SVG открывается в любом браузере):

| Исходник | Что показывает | Как открыть/править |
|---|---|---|
| `architecture.dot` (Graphviz) | архитектура: DLL, import lib, клиент, launcher, результаты, скрипты | любой текстовый редактор; просмотр онлайн: вставить в <https://dreampuf.github.io/GraphvizOnline/> |
| `loading_sequence.dot` | порядок неявной загрузки DLL, случаи «нет DLL» и «нет функции» | то же |
| `client_flow.dot` | алгоритм клиента | то же |
| `error_handling.dot` | сценарии ошибок и реакция программы | то же |
| `architecture.drawio` (draw.io) | редактируемая схема архитектуры | <https://app.diagrams.net> → File → Open from → Device, либо draw.io Desktop |

Перерисовать после правки `.dot`: установить [Graphviz](https://graphviz.org/download/) и запустить `render_diagrams.bat`
(он же обновит `graphics\index.html`). Без Graphviz можно использовать уже готовые файлы из `diagrams\rendered\`.
