#!/bin/bash
# Build on this Mac so the signing identity belongs to the person installing.
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
root="$HOME/Library/Application Support/LivsynMulti"
app="$HOME/Applications/LivsynMulti/灵生多模型.app"
if [[ "$(uname -s)" != Darwin || "$(uname -m)" != arm64 ]]; then
    echo "请使用 Apple 芯片 Mac，并在原生终端运行安装程序。"; exit 1
fi
if [[ "$(sw_vers -productVersion | cut -d. -f1)" -lt 14 ]]; then
    echo "需要 macOS 14 或更高版本。"; exit 1
fi
if ! xcrun --find swiftc >/dev/null 2>&1 || ! /usr/bin/python3 -V >/dev/null 2>&1; then
    echo "请在终端运行 xcode-select --install，完成后重新安装。"; exit 1
fi
if [[ -e "$app" ]] && pgrep -x LivsynMulti >/dev/null; then
    echo "请先退出「灵生多模型」，再执行安装。"; exit 1
fi
mkdir -p "$root"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
download(){
    local url="$1" file="$2" digest="$3"
    curl --fail --location --show-error --progress-bar --retry 2 --connect-timeout 20 -o "$tmp/$file" "$url"
    (cd "$tmp"; echo "$digest  $file" | shasum -a 256 -c -)
}
echo "[1/4] 检查本地语音环境"
uv_bin=$(command -v uv || true)
if [[ -z "$uv_bin" ]]; then
    uv_bin="$root/bin/uv"
    if [[ ! -x "$uv_bin" ]]; then
        echo "正在为 LivsynDive 下载 uv，不修改系统 Python 或终端配置。"
        download https://github.com/astral-sh/uv/releases/download/0.13.9/uv-aarch64-apple-darwin.tar.gz uv.tar.gz 5aeca67f2283f75235de40d0bd9c0a5bbc5fce23b6d48b3bf9fa1b2db08382ca
        tar -xzf "$tmp/uv.tar.gz" -C "$tmp" uv-aarch64-apple-darwin/uv
        mkdir -p "$root/bin"
        install -m 755 "$tmp/uv-aarch64-apple-darwin/uv" "$uv_bin"
    fi
fi
if [[ ! -x "$root/voice/bin/python" ]];then "$uv_bin" venv --python 3.12 "$root/voice";fi
"$uv_bin" pip install --python "$root/voice/bin/python" -r requirements.txt
"$root/voice/bin/python" -I -B -c 'import numpy, sherpa_onnx'
fetch_model(){
    local name="$1" tag="$2" model="$3" digest="$4" file="$5"
    if [[ -f "$root/$name/$file" && -f "$root/$name/tokens.txt" ]]; then return; fi
    if [[ -e "$root/$name" ]];then echo "$root/$name 模型不完整，请先备份后移走该目录";exit 1;fi
    echo "正在下载 $model"
    download "https://github.com/k2-fsa/sherpa-onnx/releases/download/$tag/$model.tar.bz2" "$name.tar.bz2" "$digest"
    tar -xjf "$tmp/$name.tar.bz2" -C "$tmp"
    [[ -f "$tmp/$model/$file" && -f "$tmp/$model/tokens.txt" ]]
    mv "$tmp/$model" "$root/$name"
}
echo "[2/4] 检查语音模型，首次下载约 315 MiB"
fetch_model asr asr-models sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17 7d1efa2138a65b0b488df37f8b89e3d91a60676e416f515b952358d83dfd347e model.int8.onnx
if [[ ! -f "$root/asr/silero_vad.onnx" ]]; then
    echo "正在下载 silero_vad.onnx"
    download "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx" "silero_vad.onnx" "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6"
    mv "$tmp/silero_vad.onnx" "$root/asr/silero_vad.onnx"
fi
fetch_model tts tts-models vits-melo-tts-zh_en e58351ed7149f290a54534538badd4077cdbe6fddc964b24d0bee870415d1514 model.onnx
echo "[3/4] 本机编译并签名"
bash ./build.sh
echo "[4/4] 打开灵生多模型。首次使用请打开设置，确认线路和所需权限。"
open "$app"
