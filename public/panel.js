export function panel({ dialog, post, get, setContent, preview }) {
  const body = dialog.querySelector("section"),
    $ = (id) => document.getElementById(id);
  let previewing = false,
    original,
    files = [],
    urls = [],
    draft;
  function open(html) {
    body.innerHTML = html + '<p id="notice"></p>';
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  function run(fn) {
    return async () => {
      try {
        await fn();
      } catch (e) {
        $("notice").textContent = e.message;
      }
    };
  }
  dialog.querySelector(".close").onclick = () => dialog.close();
  $("help").onclick = () =>
    open(
      "<h2>探索星河</h2>点击「手势」开启摄像头，画面只在本机处理。<p>握拳聚合，左右移动旋转<br>摊开手掌进入星空，捏合摘星并拖动<br>松手后停留五秒，握拳全部收回<br>双手比心送祝福，比耶放烟花<br>双手拉开或靠近缩放</p>也可以点击底部按钮切换场景，拖动旋转或摘星，双指或滚轮缩放。",
    );
  $("settings").onclick = () => {
    if (draft) return edit();
    open(
      '<h2>星河设置</h2><input type="password" id="admin" placeholder="管理密码"><button id="enter">进入管理</button><details><summary>所有者修改管理密码</summary><input id="owner" type="password" placeholder="所有者密码"><input id="new" type="password" placeholder="新管理密码，至少 8 位"><button id="change">更新密码</button></details>',
    );
    $("enter").onclick = run(async () => {
      original = await post("login", {
        role: "admin",
        password: $("admin").value,
      });
      draft = structuredClone(original);
      edit();
    });
    $("change").onclick = run(async () => {
      await post("password", {
        owner: $("owner").value,
        password: $("new").value,
      });
      $("notice").textContent = "管理密码已更新";
      $("new").value = $("owner").value = "";
    });
  };
  function add(f) {
    urls.push(URL.createObjectURL(f));
    return "@" + (files.push(f) - 1);
  }
  const url = (s) => (s.startsWith("@") ? urls[+s.slice(1)] : s);
  function media(s) {
    return s.startsWith("@") ? url(s) : "/media/" + s;
  }
  function edit() {
    previewing = false;
    open(
      '<h2>管理星河</h2><p id="count"></p><button id="save">保存更新</button><button id="preview">预览</button><button id="exit">放弃并退出</button><p>比心祝福语</p><input maxlength="150" id="greeting"><label>更换音乐 · MP3<input type="file" accept="audio/mpeg" id="mp3"></label><audio id="sample" controls style="max-width:100%"></audio><p>批量添加照片</p><input id="upload" type="file" multiple accept="image/jpeg,image/webp,image/png"><div id="photos"></div><p>歌词与留言</p><div id="texts"></div><button id="add">＋ 添加文字</button>',
    );
    $("greeting").value = draft.message;
    $("greeting").oninput = (e) => (draft.message = e.target.value);
    if (draft.music) $("sample").src = media(draft.music);
    $("mp3").onchange = (e) => {
      if (e.target.files.length)
        $("sample").src = media((draft.music = add(e.target.files[0])));
    };
    $("upload").onchange = (e) => {
      for (let f of e.target.files) draft.photos.push(add(f));
      list();
    };
    $("add").onclick = () => {
      draft.texts.push("");
      list();
      $("texts").lastChild.firstChild.focus();
    };
    function list() {
      $("count").textContent =
        draft.photos.length +
        " 张照片 · " +
        draft.texts.length +
        " 组文字 · 共 " +
        (draft.photos.length + draft.texts.length) +
        " 颗星";
      for (let key of ["photos", "texts"]) {
        $(key).replaceChildren();
        draft[key].forEach((value, i) => {
          let row = document.createElement("div");
          row.className = "row";
          if (key === "photos") {
            row.innerHTML =
              '<img><button>替换</button><input type="file" accept="image/jpeg,image/png,image/webp" hidden>';
            row.firstChild.src = media(value);
            row.children[1].onclick = () => row.querySelector("input").click();
            row.children[2].onchange = (e) => {
              if (e.target.files.length) {
                draft.photos[i] = add(e.target.files[0]);
                list();
              }
            };
          } else {
            row.innerHTML = '<textarea maxlength="200"></textarea>';
            row.firstChild.value = value;
            row.firstChild.oninput = (e) => (draft.texts[i] = e.target.value);
          }
          const del = document.createElement("button");
          del.textContent = "删除";
          del.onclick = () => {
            draft[key].splice(i, 1);
            list();
          };
          row.append(del);
          $(key).append(row);
        });
      }
    }
    list();
    $("preview").onclick = () => {
      previewing = true;
      setContent({
        ...draft,
        photos: draft.photos.map(url),
        music: url(draft.music),
      });
      dialog.close();
      preview();
    };
    $("save").onclick = run(async () => {
      let form = new FormData();
      form.append("content", JSON.stringify(draft));
      files.forEach((f) => form.append("files", f));
      original = document.documentElement.hasAttribute("data-cloud")
        ? await cloudSave(post, draft, files)
        : await post("save", form);
      await exit();
    });
    async function exit() {
      await post("lock", {});
      setContent(original);
      draft = null;
      dialog.close();
      urls.forEach((s) => URL.revokeObjectURL(s));
      urls = [];
      files = [];
      body.replaceChildren();
    }
    $("exit").onclick = run(exit);
  }
  dialog.onclose = () => {
    body.querySelector("audio")?.pause();
    if (!draft) body.replaceChildren();
    else if (!previewing) $("exit").click();
  };
}

async function cloudSave(post, draft, files) {
  const content = structuredClone(draft);
  async function upload(name) {
    if (!name.startsWith("@")) return name;
    const file = files[Number(name.slice(1))];
    if (file.size > 20 * 1024 * 1024) throw Error("单个文件不能超过 20 MiB");
    const { url, path } = await post("upload", { type: file.type });
    const result = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
    });
    if (!result.ok) throw Error("上传失败，请检查文件大小和网络");
    return path;
  }
  for (let i = 0; i < content.photos.length; i++)
    content.photos[i] = await upload(content.photos[i]);
  content.music = await upload(content.music);
  return post("save", content);
}
