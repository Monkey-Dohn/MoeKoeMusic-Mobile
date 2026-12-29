// 哼唱/清唱识别（GuessSingSong，8kHz 单声道 16 位 PCM）
module.exports = (params, useAxios) => {
  const pcm = params?.data || Buffer.alloc(0);
  const paramsMap = {
    reqid: String(params?.reqid || Date.now()),
    pcm_sn: String(params?.pcm_sn ?? Math.floor(pcm.length / 1000)),
    pcm_type: '1',
    last: params?.last === false ? '0' : '1',
  };

  return useAxios({
    url: '/v3/GuessSingSong',
    baseURL: 'https://fingerprinthum.kugou.com',
    encryptType: 'android',
    method: 'POST',
    data: pcm,
    params: paramsMap,
    cookie: params?.cookie || {},
    headers: { 'content-type': 'application/octet-stream', 'user-agent': 'KuGou/11490 (Android)' },
  });
};
