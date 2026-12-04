# 各层工具清单（2026-12-03）

框架分 **4 层 + 2 个模块**：

1. 源层（原始数据层）
2. 数据层
3. 加工层
4. 展示层
5. 审核模块（横跨各层）
6. 调度模块（经理）

每类代理只用它这一层和下面一层给的工具，不写自由代码。

状态说明：

- **有**：已有，继续用。
- **改**：已有，要改。
- **收回**：从数据层代理手里拿走。
- **新**：要新做。

---

## 1. 源层：数据源维护员

| 工具 | 作用 | 状态 |
|---|---|---|
| `source_catalog` | 查找整理好的数据源 | 改：RankWiki 只列逐个整理过的数据源（现 313 个），不列门户和目录线索 |
| `raw_spec` | 读一个数据源的完整说明：参数、返回字段、条款、示例、注意事项 | 有 |
| `source_describe` | 列出一个数据源的操作和参数 | 改：同上，只认整理好的数据源 |
| `source_get` | 按说明取数，结果统一存到我们服务器 | 改：同上；没整理的数据源一律拒绝，并提示"等整理好再用" |
| `source_status` | 数据源近 7 天能不能用、被限流、出错 | 有 |
| `raw_note` | 维护员记录数据源的变化（字段改名、接口迁移） | 有 |
| `find_sources` / `web_search` / `site_search` | 找新数据源的线索 | 有，只用来研究，不用来取数 |
| `fetch_data`、`extract_tables`、`browse_page`、`crawl_pages`、`inspect_page`、`extract_fields`、`llm_extract`、`sdmx_flows`、`sdmx_data`、`ckan_search`、`socrata_query`、`call_public_source`、`list_public_sources`、`source_profile` | 直接抓网页、调用未整理的接口 | 收回：只留给维护员研究新数据源。数据层代理不能用，菜谱里也不能用 |

## 2. 数据层：数据管理员（综合数据平台，存储工具要全）

**类和模板**

| 工具 | 作用 | 状态 |
|---|---|---|
| `set_entity_schema` | 定义类：字段、单位、身份规则、成员范围 | 有 |
| `define_metric` / `promote_attribute` | 定义可排名的度量；把属性升级为度量 | 有 |
| `class_get` | 读一个类的完整模板和继承关系 | 新 |

**成员和字段**（主库：关系 + 文档）

| 工具 | 作用 | 状态 |
|---|---|---|
| `entity_upsert` | 把数据集写成成员，按身份去重 | 改：只收来自整理好数据源的数据集 |
| `entity_get` / `entity_search` | 读一个成员；按词和语义搜索 | 有 |
| `entity_merge` / `entity_split` | 合并重复成员 / 拆开误合并的成员，可撤销 | 新 |
| `entity_retire` / `entity_restore` | 下架成员及恢复 | 新 |

**时间序列**（度量值）

| 工具 | 作用 | 状态 |
|---|---|---|
| `series_read` | 读一个成员或一组成员某度量的全部年份、全部来源 | 新 |
| `retract_observations` | 撤回错误的值 | 有 |
| `declare_no_history` | 声明某度量没有历史数据 | 有 |

**关系图**

| 工具 | 作用 | 状态 |
|---|---|---|
| `relation_write` | 写关系，比如"位于""属于""制造商" | 新（现在只能随 `entity_upsert` 顺带写入） |
| `relation_query` | 按关系逐步走，比如城市 → 省 → 国家 | 新 |

**空间**

| 工具 | 作用 | 状态 |
|---|---|---|
| `geo_write` | 写坐标、范围、形状 | 新 |
| `geo_query` | 查附近的成员、某区域内的成员 | 新 |

**文件和长文**

| 工具 | 作用 | 状态 |
|---|---|---|
| `file_store` | 从整理好的数据源下载文件存进文件库，并挂到成员的字段上 | 新 |
| `file_list` / `file_read` | 列出、读取文件 | 新 |
| `doc_write` / `doc_search` | 写长文本、按段落检索 | 新 |

**索引**

| 工具 | 作用 | 状态 |
|---|---|---|
| `index_rebuild` | 重建语义、关键词、空间、关系索引 | 新 |

**查询和接口**

| 工具 | 作用 | 状态 |
|---|---|---|
| `data_query` | 用框架的查询语言取数 | 有 |
| `define_api` | 定义命名查询，给展示层用 | 有 |
| `metric_table` | 生成可直接排名的表 | 有 |

**采集菜谱**

| 工具 | 作用 | 状态 |
|---|---|---|
| `save_recipe` / `run_recipe` | 保存、运行定时采集 | 改：每一步只能用 `source_get` + 数据层工具 |
| `bulk_import` | 导入超大文件 | 改：只收来自整理好数据源的文件 |

**来源登记**

| 工具 | 作用 | 状态 |
|---|---|---|
| `record_sources` / `record_universe_check` | 登记来源调查、成员核对 | 有 |

**体检**

| 工具 | 作用 | 状态 |
|---|---|---|
| `coverage` / `team_state` | 类的数据覆盖情况、整体状态 | 有 |
| `store_size` | 各存储的用量 | 新 |

**快照**

| 工具 | 作用 | 状态 |
|---|---|---|
| `snapshot` / `restore` | 改大批数据前先拍快照，出错可回滚 | 新 |

## 3. 加工层：数据管理员兼任

| 工具 | 作用 | 状态 |
|---|---|---|
| `query_data` / `describe_data` | 筛选、关联、变形、统计数据集 | 有 |
| `compute_metric` | 算派生度量和综合指数，记下公式和输入 | 有 |
| `metric_sensitivity` | 检验综合排名对权重稳不稳 | 有 |
| `unit_normalize` | 统一单位、量级 | 新（现在藏在写入环节里，没有单独的工具） |
| `reconcile` | 多个来源对同一个值，选值并记下理由 | 新 |
| `outliers` | 找出离群的值 | 新（现在只在审核里有） |
| `recompute` | 输入变了，自动重算下游 | 新 |

## 4. 展示层：编辑

| 工具 | 作用 | 状态 |
|---|---|---|
| `create_page` / `propose_subtopics` | 加页面、拆子页面 | 有 |
| `save_ranking` | 保存排名（类 + 筛选条件） | 有 |
| `set_entity_template` / `define_page_class` | 成员页模板、页面类型 | 有 |
| `presentation` | 查看数据层能提供什么 | 有 |
| `missing_pages` / `read_inbox` / `triage_queries` | 缺的页面、读者需求 | 有 |
| `save_plan` / `close_plan_items` | 计划 | 有 |
| `view_page` / `preview_page` | 像读者一样看页面 | 有 |

## 5. 审核模块

| 工具 | 作用 | 状态 |
|---|---|---|
| `audit_class` | 程序检查一个类的数据 | 有 |
| `quality_check` | 排名上线前的门槛 | 有 |
| `propose_check` | 新增全站检查 | 有 |
| `source_check` | 查某个值是不是来自整理好的数据源 | 新 |

## 6. 调度模块：经理

| 工具 | 作用 | 状态 |
|---|---|---|
| `team_state` | 看全局 | 有 |
| 派活（requests） | 派任务 | 有 |
| `record_decision` / `set_topic_brief` | 记录决定、改主题简介 | 有 |
| `report_issue` / `request_access` | 上报人工 | 有 |

---

## 做的顺序

1. RankWiki 只用整理好的数据源：收回直接抓取工具，三个取数入口和菜谱都只认这 313 个。已有的旧菜谱改为待重做，交给数据管理员换成整理好的数据源；已有的数据先保留，不删。
2. 数据层存储工具，按上面的"新"逐个做：关系图、空间、文件和长文、时间序列、合并拆分下架、快照、索引重建、用量。
3. 加工层的四个新工具。
4. 审核模块的 `source_check`。
