from PIL import Image,ImageDraw
import os
for size,out in [(64,'inkpad/ICON.PNG'),(256,'inkpad/ICON_256.PNG'),(256,'inkpad/app/ui/images/icon_256.png'),(64,'inkpad/app/ui/images/icon_64.png'),(128,'extension/icon.png')]:
 im=Image.new('RGBA',(512,512))
 d=ImageDraw.Draw(im)
 for y in range(512):d.line((0,y,511,y),fill=(63-y*34//512,127-y*56//512,255-y*42//512))
 mask=Image.new('L',im.size);ImageDraw.Draw(mask).rounded_rectangle((0,0,511,511),124,255);im.putalpha(mask)
 d.rounded_rectangle((127,92,375,420),28,outline='white',width=23)
 for y in [160,232,304,374]:d.rounded_rectangle((94,y-14,164,y+8),11,fill='white')
 d.line([(214,177),(300,177)],fill='#a6e5ff',width=22)
 for w,c in [(83,'#2a60d4'),(45,'#fff')]:
  d.line([(258,342),(430,170)],fill=c,width=w)
 d.polygon([(242,326),(226,372),(274,358)],fill='white')
 im.resize((size,size),Image.Resampling.LANCZOS).save(out)
