package com.nutriscan.ai;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.util.concurrent.*;

@CapacitorPlugin(name="PackagedFoods")
public class PackagedFoods extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private SQLiteDatabase db;

    private SQLiteDatabase open() throws IOException {
        if (db != null) return db;
        File file = new File(getContext().getNoBackupFilesDir(), "products-20261019-v1.db");
        if (!file.exists()) {
            File temp = new File(file.getParentFile(), file.getName()+".tmp");
            try (InputStream in=getContext().getAssets().open("products.db");
                 OutputStream out=new FileOutputStream(temp)) {
                byte[] buffer=new byte[65536];
                int count;
                while ((count=in.read(buffer))!=-1) out.write(buffer,0,count);
            }
            if (!temp.renameTo(file)) throw new IOException("Cannot install food database");
        }
        db = SQLiteDatabase.openDatabase(file.getPath(), null, SQLiteDatabase.OPEN_READONLY |
                SQLiteDatabase.NO_LOCALIZED_COLLATORS);
        return db;
    }

    @PluginMethod
    public void find(PluginCall call) {
        worker.execute(() -> {
            try {
                String code=call.getString("code","");
                String words=call.getString("words","").trim();
                String sql;
                String[] args;
                if (code.matches("[0-9]{14}")) {
                    sql="SELECT * FROM products WHERE code=?";
                    args=new String[]{code};
                } else if (words.length()>=2 && words.length()<=120 && words.matches("[\\p{L}\\p{N}\\p{M} ]+")) {
                    StringBuilder term=new StringBuilder();
                    for (String part: words.split(" +")) term.append('"').append(part).append("\" ");
                    sql="SELECT p.* FROM names JOIN products p ON names.rowid=p.rowid WHERE names MATCH ? "+
                        "ORDER BY (lower(p.title)=?) DESC,(lower(p.brand)=?) DESC,length(p.title),p.code LIMIT 80";
                    args=new String[]{term.toString().trim(),words,words};
                } else {
                    JSObject empty=new JSObject(); empty.put("items",new JSArray()); call.resolve(empty);
                    return;
                }
                JSArray results=new JSArray();
                try(Cursor cur=open().rawQuery(sql,args)) {
                    while(cur.moveToNext()){
                        JSObject row=new JSObject();
                        for(int i=0;i<cur.getColumnCount();i++){
                            if(i<5) row.put(cur.getColumnName(i),cur.getString(i));
                            else row.put(cur.getColumnName(i),cur.getDouble(i));
                        }
                        results.put(row);
                    }
                }
                JSObject result=new JSObject();
                result.put("items",results);
                call.resolve(result);
            } catch(Exception e) { call.reject("Offline food lookup failed",e); }
        });
    }

    @Override protected void handleOnDestroy(){
        worker.execute(()->{if(db!=null)db.close();});
        worker.shutdown();
    }
}