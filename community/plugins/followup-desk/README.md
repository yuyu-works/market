# 待办跟进台

智能体和 Bot 写入待办，你在侧边栏或会话旁边统一查看。

- **优先级**：高、中、低、无。
- **类别**：完全自定义，可以新增、改名、排序、删除，每类可选图标。
- **筛选和排序**：按关键词、优先级、类别、相关人、截止日期和状态筛选；按截止日期、优先级、相关人、标题、最近修改或添加时间排序。
- **也能手动**：在面板里直接新增和编辑。


## 给智能体的工具

| 工具 | 作用 |
| --- | --- |
| `list_followups` | 列出待办和你的类别名称 |
| `save_followup` | 新增或修改；类别、相关人和标题都相同的算同一条 |
| `complete_followup` | 标为完成，或重新打开 |

智能体只能使用你建好的类别。想让 Bot 或定时任务自动更新，在它的说明里加一句即可，例如：“做完后，把需要我跟进的事写进待办跟进台，写之前先列出已有的。”

## 隐私

只需要“给智能体工具”这一项权限。插件不联网，不读文件和会话。数据保存在本机的 鱼鱼 Code 插件存储里，**卸载插件时会一起删除**。智能体列出待办时，内容会像它读到的其他内容一样发给它的模型服务商。

---

## English

Your agents and Bots write follow-ups; you see them in one place, in the sidebar or beside a session.

- **Priority**: high, medium, low or none.
- **Categories**: your own. Add, rename, reorder and delete them, each with an icon.
- **Filter and sort**: by text, priority, category, person, due date and state; sorted by due date, priority, person, title, last change or date added.
- **By hand too**: add and edit follow-ups in the panel.

### Tools for agents

| Tool | What it does |
| --- | --- |
| `list_followups` | Lists follow-ups and the names of your categories |
| `save_followup` | Adds or changes one. The same category, person and title stay one entry |
| `complete_followup` | Marks one as done, or opens it again |

Agents can only use categories you made. To have a Bot or a Routine keep the desk up to date, tell it in its instructions, for example: "When you finish, save what I have to follow up on to the Follow-up desk. List what is there first."

### Privacy

The only permission is "Give agents tools". The plugin has no network access and reads no files or conversations. Everything is kept in Yuyu Code's plugin storage on your computer and **is deleted when you uninstall the plugin**. An agent that lists your follow-ups sends them to its model provider, as with anything it reads.
